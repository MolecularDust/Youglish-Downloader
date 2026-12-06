// Optional offline integration check: synthetic input, a fixture extractor and the pinned FFmpeg.
import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  rmSync,
  mkdirSync,
  symlinkSync,
  writeFileSync,
  readdirSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { WorkerClient } from "./worker-client.mjs";
const enabled =
  process.env.YOUGLISH_MEDIA_TEST === "1" && process.platform === "darwin";
test(
  "worker publishes verified synthetic media and keeps both files through the Electron callback",
  { skip: !enabled, timeout: 30_000 },
  async () => {
    const root = mkdtempSync(join(tmpdir(), "youglish-media-fixture-"));
    const tools = resolve(".tools/electron/media");
    const media = join(root, "media"),
      destination = join(root, "downloads");
    const data = join(root, "profile");
    mkdirSync(destination);
    mkdirSync(join(media, "bin"), { recursive: true });
    mkdirSync(join(media, "yt-dlp"));
    for (const name of ["ffmpeg", "ffprobe", "deno"])
      symlinkSync(join(tools, "bin", name), join(media, "bin", name));
    symlinkSync(join(tools, "yt-dlp-plugins"), join(media, "yt-dlp-plugins"));
    symlinkSync(join(tools, "cacert.pem"), join(media, "cacert.pem"));
    const seed = join(root, "seed.mp4");
    const generated = spawnSync(join(tools, "bin/ffmpeg"), [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "testsrc=size=320x180:rate=25",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440:sample_rate=48000",
      "-t",
      "2",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      seed,
    ]);
    assert.equal(
      generated.status,
      0,
      "Pinned FFmpeg must generate synthetic media",
    );
    const fixture = join(root, "extractor.cjs");
    writeFileSync(
      fixture,
      `const fs=require('node:fs'),path=require('node:path'); const args=process.argv.slice(2); const cookie=args[args.indexOf('--cookies')+1]; if(!cookie || !fs.readFileSync(cookie,'utf8').includes('fixture') || (fs.statSync(cookie).mode & 0o777)!==0o600) process.exit(1); const target=path.join(args[args.indexOf('--paths')+1],'fixture.mp4'); fs.copyFileSync(${JSON.stringify(seed)},target); console.log('PROGRESS|100%|1000|1000|0'); console.log('FILE|'+target);`,
    );
    const quote = (value) => "'" + value.replaceAll("'", "'\\''") + "'";
    writeFileSync(
      join(media, "yt-dlp/yt-dlp_macos"),
      `#!/bin/sh\nexec ${quote(process.execPath)} ${quote(fixture)} "$@"\n`,
      { mode: 0o755 },
    );
    let snapshots = 0,
      confirms = 0;
    const client = new WorkerClient(
      resolve("src-tauri/target/debug/youglish-worker"),
      {
        data,
        media,
        snapshot: async () => {
          snapshots++;
          return "# Netscape HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t0\tSAPISID\tfixture\n";
        },
        confirm: async () => {
          confirms++;
          return "keep";
        },
      },
    );
    const complete = (id) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          client.off("job", listener);
          reject(new Error("Media job timed out"));
        }, 20_000);
        function listener(job) {
          if (
            job.id === id &&
            ["completed", "failed", "canceled"].includes(job.state)
          ) {
            clearTimeout(timer);
            client.off("job", listener);
            job.state === "completed"
              ? resolve(job)
              : reject(new Error(job.message));
          }
        }
        client.on("job", listener);
        client.call("jobs").then((jobs) => jobs.forEach(listener), reject);
      });
    try {
      const settings = await client.call("get_settings");
      await client.call("save_settings", {
        settings: { ...settings, browser: "app", destination },
      });
      const request = {
        url: "https://youtu.be/I2xDZlpInik",
        title: "Synthetic test",
        fileName: "fixture",
        destination,
        container: "mp4",
        resolution: null,
        codec: "h264",
        audio: "best",
        mode: "video",
        subtitle: "",
        section: null,
        precise: false,
        duration: 2,
      };
      const first = await complete(await client.call("enqueue", { request }));
      const second = await complete(await client.call("enqueue", { request }));
      assert.notEqual(first.path, second.path);
      assert.equal(confirms, 1);
      assert.equal(snapshots, 4);
      assert.equal(readdirSync(destination).length, 2);
      assert.deepEqual(readdirSync(join(data, "Cache/sessions")), []);
      for (const job of [first, second]) {
        assert.ok(existsSync(job.path));
        const probe = spawnSync(
          join(tools, "bin/ffprobe"),
          [
            "-v",
            "error",
            "-show_entries",
            "format=duration:stream=codec_type",
            "-of",
            "json",
            job.path,
          ],
          { encoding: "utf8" },
        );
        const info = JSON.parse(probe.stdout);
        assert.ok(Math.abs(Number(info.format.duration) - 2) < 0.1);
        assert.deepEqual(info.streams.map((s) => s.codec_type).sort(), [
          "audio",
          "video",
        ]);
      }
    } finally {
      await client.stop();
      rmSync(root, { recursive: true, force: true });
    }
  },
);

test(
  "closing the worker cancels an active caption process, closes private stdin and removes snapshots",
  { skip: !enabled, timeout: 10_000 },
  async () => {
    const root = mkdtempSync(join(tmpdir(), "youglish-shutdown-fixture-"));
    const media = join(root, "media"),
      data = join(root, "profile"),
      pidPath = join(root, "child.pid");
    const tools = resolve(".tools/electron/media");
    mkdirSync(join(media, "yt-dlp"), { recursive: true });
    symlinkSync(join(tools, "yt-dlp-plugins"), join(media, "yt-dlp-plugins"));
    symlinkSync(join(tools, "cacert.pem"), join(media, "cacert.pem"));
    const fixture = join(root, "blocked.cjs");
    writeFileSync(
      fixture,
      `const fs=require('node:fs'); if(fs.readFileSync(0,'utf8')!=='') process.exit(1); fs.writeFileSync(${JSON.stringify(pidPath)},String(process.pid)); setInterval(()=>{},1000);`,
    );
    const quote = (value) => "'" + value.replaceAll("'", "'\\''") + "'";
    writeFileSync(
      join(media, "yt-dlp/yt-dlp_macos"),
      `#!/bin/sh\nexec ${quote(process.execPath)} ${quote(fixture)} "$@"\n`,
      { mode: 0o755 },
    );
    const client = new WorkerClient(
      resolve("src-tauri/target/debug/youglish-worker"),
      {
        data,
        media,
        snapshot: async () =>
          "# Netscape HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t0\tSAPISID\tfixture\n",
        confirm: async () => "cancel",
      },
    );
    try {
      const settings = await client.call("get_settings");
      await client.call("save_settings", {
        settings: { ...settings, browser: "app" },
      });
      const caption = client
        .call("caption_track", {
          url: "https://youtu.be/I2xDZlpInik",
          language: "en",
        })
        .then(
          () => {
            throw new Error("Blocked fixture unexpectedly finished");
          },
          () => {},
        );
      for (let i = 0; i < 50 && !existsSync(pidPath); i++)
        await new Promise((resolve) => setTimeout(resolve, 50));
      assert.ok(
        existsSync(pidPath),
        "Media stdin must be closed before its process starts",
      );
      const { readFileSync } = await import("node:fs");
      const pid = Number(readFileSync(pidPath, "utf8"));
      await client.stop();
      await caption;
      assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
      assert.deepEqual(readdirSync(join(data, "Cache/sessions")), []);
      assert.deepEqual(readdirSync(join(data, "Cache/captions")), []);
    } finally {
      await client.stop();
      rmSync(root, { recursive: true, force: true });
    }
  },
);
