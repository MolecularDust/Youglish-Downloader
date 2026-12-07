import { spawn, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  copyFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { resolve, join, dirname, delimiter } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);
const action = process.argv[2] || "dev";
const release = ["build", "package"].includes(action);
const env = {
  ...process.env,
  PATH: [
    resolve(".tools/cargo/bin"),
    join(homedir(), ".cargo/bin"),
    process.env.PATH,
  ].join(delimiter),
};
if (existsSync(".tools/cargo/bin/cargo")) {
  env.CARGO_HOME ||= resolve(".tools/cargo");
  env.RUSTUP_HOME ||= resolve(".tools/rustup");
}
function run(cmd, args) {
  const result = spawnSync(cmd, args, { stdio: "inherit", env });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${cmd} failed (${result.status})`);
}
function node(script, ...args) {
  run(process.execPath, [script, ...args]);
}
function stageMedia() {
  const cache = resolve(process.env.YOUGLISH_TOOL_CACHE || ".tools");
  const suffix = process.platform === "win32" ? ".exe" : "";
  const manifestName =
    process.platform === "win32"
      ? process.arch === "arm64"
        ? "tool-manifest-windows-arm64.json"
        : "tool-manifest-windows.json"
      : "tool-manifest.json";
  if (!["darwin", "win32"].includes(process.platform))
    throw new Error(
      "Electron media packaging currently supports macOS and Windows",
    );
  const prepared = dirname(cache);
  const manifest = JSON.parse(
    readFileSync(join(prepared, "docs", manifestName), "utf8"),
  );
  const target =
    process.platform === "darwin"
      ? `${process.arch === "arm64" ? "aarch64" : "x86_64"}-apple-darwin`
      : `${process.arch === "arm64" ? "aarch64" : "x86_64"}-pc-windows-msvc`;
  const media = resolve(".tools/electron/media");
  const staged = [];
  for (const name of ["yt-dlp", "ffmpeg", "ffprobe", "deno"]) {
    const source =
      process.platform === "darwin" && name === "yt-dlp"
        ? join(prepared, "src-tauri/yt-dlp-macos/yt-dlp_macos")
        : join(prepared, "src-tauri/binaries", `${name}-${target}${suffix}`);
    if (!existsSync(source))
      throw new Error(
        `Missing pinned ${name}. Run node scripts/install-tools.mjs and npm run prepare:sidecars first.`,
      );
    const pin = manifest.find((entry) => entry.name === name);
    const hash = createHash("sha256")
      .update(readFileSync(source))
      .digest("hex");
    if (!pin || pin.target !== target || pin.sha256 !== hash)
      throw new Error(
        `Pinned ${name} does not match ${manifestName}. Run the existing tool preparation workflow for this architecture.`,
      );
    staged.push({ name, source });
  }
  rmSync(media, { recursive: true, force: true });
  mkdirSync(join(media, "bin"), { recursive: true });
  for (const { name, source } of staged) {
    if (process.platform === "darwin" && name === "yt-dlp")
      cpSync(join(prepared, "src-tauri/yt-dlp-macos"), join(media, "yt-dlp"), {
        recursive: true,
        verbatimSymlinks: true,
      });
    else copyFileSync(source, join(media, "bin", name + suffix));
  }
  cpSync("src-tauri/resources/yt-dlp-plugins", join(media, "yt-dlp-plugins"), {
    recursive: true,
  });
  copyFileSync("src-tauri/resources/cacert.pem", join(media, "cacert.pem"));
  if (process.platform === "win32") {
    // Same app-local runtime used by the existing Windows payload, beside each media executable.
    const result = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { stageCrt } from './scripts/windows-payload.mjs'; stageCrt(${JSON.stringify(join(media, "bin"))});`,
      ],
      { stdio: "inherit", env },
    );
    if (result.status !== 0)
      throw new Error("Could not stage Windows media runtime");
  }
}
if (!["dev", "worker", "build", "package"].includes(action))
  throw new Error("Use dev, worker, build or package");
run("cargo", [
  "build",
  "--manifest-path",
  "src-tauri/Cargo.toml",
  "--no-default-features",
  "--features",
  "electron-worker",
  "--bin",
  "youglish-worker",
  ...(release ? ["--release"] : []),
]);
if (action === "worker") process.exit(0);
stageMedia();
node("node_modules/typescript/bin/tsc", "-b");
node("node_modules/vite/bin/vite.js", "build");
if (action === "package") {
  const args = process.argv.slice(3);
  if (process.platform === "win32" && !args.includes("--dir")) {
    env.YOUGLISH_WINDOWS_SETUP = "1";
    args.push("--dir");
  }
  node(
    "node_modules/electron-builder/cli.js",
    "--config",
    "electron-builder.cjs",
    ...args,
  );
} else if (action === "dev") {
  const child = spawn(process.execPath, ["node_modules/electron/cli.js", "."], {
    stdio: "inherit",
    env,
  });
  child.on("exit", (code) => {
    process.exitCode = code ?? 1;
  });
}
