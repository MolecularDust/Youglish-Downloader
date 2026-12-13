import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { WorkerClient } from "./worker-client.mjs";
const executable = resolve(
  "src-tauri/target/debug",
  process.platform === "win32" ? "youglish-worker.exe" : "youglish-worker",
);
test(
  "real Rust worker handles concurrent RPC, validates requests and fresh session callbacks",
  { timeout: 15_000 },
  async () => {
    assert.ok(
      existsSync(executable),
      "Run npm run build:worker before npm run test:electron",
    );
    const data = mkdtempSync(join(tmpdir(), "youglish-worker-test-"));
    let snapshots = 0;
    const client = new WorkerClient(executable, {
      data,
      media: join(data, "media"),
      snapshot: async () => {
        snapshots++;
        throw new Error("fixture: signed out");
      },
      confirm: async () => "cancel",
    });
    try {
      const [settings, jobs, origin] = await Promise.all([
        client.call("get_settings"),
        client.call("jobs"),
        client.call("player_origin"),
      ]);
      assert.deepEqual(jobs, []);
      assert.equal(settings.browser, "");
      assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
      assert.equal(
        await client.call("normalize_url", {
          url: "https://youtu.be/I2xDZlpInik",
        }),
        "https://www.youtube.com/watch?v=I2xDZlpInik",
      );
      await assert.rejects(
        client.call("normalize_url", { url: "https://evil.test" }),
        /YouTube/,
      );
      await assert.rejects(client.call("unknown"), /Unsupported/);
      await assert.rejects(
        client.call("caption_track", {
          url: "https://youtu.be/I2xDZlpInik",
          language: "../",
        }),
        /language/,
      );
      const destination = join(data, "downloads");
      const appSettings = { ...settings, browser: "app", destination };
      mkdirSync(destination);
      await client.call("save_settings", { settings: appSettings });
      rmSync(destination, { recursive: true });
      await client.call("save_settings", {
        settings: { ...appSettings, browser: "opera" },
      });
      assert.deepEqual(await client.call("get_settings"), {
        ...appSettings,
        browser: "opera",
      });
      await assert.rejects(
        client.call("save_settings", {
          settings: { ...appSettings, destination: join(data, "missing") },
        }),
        /Choose an existing destination folder/,
      );
      await client.call("save_settings", { settings: appSettings });
      for (let i = 0; i < 2; i++)
        await assert.rejects(
          client.call("analyze", { url: "https://youtu.be/I2xDZlpInik" }),
          /Connect YouTube/,
        );
      assert.equal(snapshots, 2);
      assert.deepEqual(readdirSync(join(data, "Cache/sessions")), []);
      assert.deepEqual(await client.call("jobs"), []);
      assert.equal((await client.call("get_settings")).browser, "app");
    } finally {
      await client.stop();
      rmSync(data, { recursive: true, force: true });
    }
  },
);
