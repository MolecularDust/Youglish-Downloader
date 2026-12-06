// Package the primary Electron runtime in the existing illustrated macOS installer.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";
import { releaseName } from "./release-names.mjs";
if (process.platform !== "darwin" || !["arm64", "x64"].includes(process.arch))
  throw Error("Packaging requires native macOS Apple silicon or Intel.");
function run(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, { stdio: "inherit", ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(`${cmd} failed (${result.status})`);
  return result;
}
run("python3", ["-m", "unittest", "discover", "-s", "tools/tests"]);
// An existing, prepared cache may be shared read-only on the same OS/architecture.
if (!process.env.YOUGLISH_TOOL_CACHE)
  run(process.execPath, ["scripts/prepare-sidecars.mjs"]);
run(process.execPath, ["scripts/electron.mjs", "package", "--dir"]);
const app = resolve(
  "dist-electron",
  process.arch === "arm64" ? "mac-arm64" : "mac",
  "YouGlish Downloader Electron.app",
);
run("codesign", ["--verify", "--deep", "--strict", app]);
run(process.execPath, [
  "scripts/smoke-electron.mjs",
  join(app, "Contents/MacOS/YouGlish Downloader Electron"),
]);
run(process.execPath, [
  "node_modules/electron/cli.js",
  "electron/fixtures/account-navigation.mjs",
]);
const resources = join(app, "Contents/Resources");
const binaries = {
  electron: join(app, "Contents/MacOS/YouGlish Downloader Electron"),
  worker: join(resources, "worker/youglish-worker"),
  "yt-dlp": join(resources, "media/yt-dlp/yt-dlp_macos"),
  ffmpeg: join(resources, "media/bin/ffmpeg"),
  ffprobe: join(resources, "media/bin/ffprobe"),
  deno: join(resources, "media/bin/deno"),
};
for (const [name, path] of Object.entries(binaries)) {
  const details = spawnSync("codesign", ["-dv", "--verbose=2", path], {
    encoding: "utf8",
  });
  const entitlements = spawnSync(
    "codesign",
    ["-d", "--entitlements", ":-", path],
    { encoding: "utf8" },
  );
  if (details.status !== 0 || entitlements.status !== 0)
    throw Error(`Cannot inspect ${name}'s signature`);
  const text = entitlements.stdout + entitlements.stderr;
  if (
    text.includes("com.apple.security.cs.disable-library-validation") !==
    (name === "yt-dlp")
  )
    throw Error(`Unexpected library validation entitlement on ${name}`);
  if (
    name !== "electron" &&
    (!/flags=.*runtime/.test(details.stdout + details.stderr) ||
      /com.apple.security.cs.allow-(jit|unsigned-executable-memory)/.test(text))
  )
    throw Error(`Unexpected media signing configuration on ${name}`);
}
run(binaries["yt-dlp"], ["--version"]);
run(binaries.deno, ["eval", 'console.log("Signed interpreter runtime: OK")'], {
  env: { ...process.env, DENO_V8_FLAGS: "--jitless" },
});
run("bash", ["tools/installer/make_installer.sh", app]);
const { version } = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
);
const image = resolve(
  "src-tauri/target/release/bundle/installer",
  releaseName("darwin", process.arch, version),
);
run("hdiutil", ["verify", image]);
const hashes = {
  engine: "electron",
  version,
  architecture: process.arch,
  signing: "ad-hoc; Electron without hardened runtime; media workers hardened",
  files: {},
};
for (const [name, path] of Object.entries({
  ...binaries,
  [releaseName("darwin", process.arch, version)]: image,
}))
  hashes.files[name] = createHash("sha256")
    .update(readFileSync(path))
    .digest("hex");
writeFileSync(
  "docs/release-artifacts.json",
  JSON.stringify(hashes, null, 2) + "\n",
);
console.log(
  `Verified Electron app: ${app}\nVerified guided installer: ${image}`,
);
