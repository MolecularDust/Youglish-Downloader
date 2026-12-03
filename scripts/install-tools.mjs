if (process.platform === 'win32') { await import('./install-tools-windows.mjs'); process.exit(0); }
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  chmodSync,
  rmSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
if (process.platform !== "darwin" || !["arm64", "x64"].includes(process.arch))
  throw Error("Tool installer requires macOS on Apple Silicon or Intel.");
mkdirSync(".tools/bin", { recursive: true });
const tools = JSON.parse(
  readFileSync(new URL("../docs/tool-downloads.json", import.meta.url), "utf8"),
);
for (const tool of tools) {
  if (process.arch === "x64" && ["ffmpeg", "ffprobe"].includes(tool.name)) continue;
  if (process.arch === "x64" && tool.name === "deno") {
    tool.url = "https://github.com/denoland/deno/releases/download/v2.9.8/deno-x86_64-apple-darwin.zip";
    tool.sha256 = "4b2f5edd2639b7470f034238b321d7002d8dfb4726d8558f52c17afac370eb2c";
  }
  console.log(`Downloading ${tool.name}`);
  const response = await fetch(tool.url);
  if (!response.ok) throw Error(`HTTP ${response.status}: ${tool.name}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== tool.sha256)
    throw Error(
      `Checksum mismatch for ${tool.name}. Refusing to use changed upstream content.`,
    );
  if (tool.dir) {
    // Unpacked (onedir) build: starts in ~0.2 s instead of unpacking itself on every launch.
    const archive = `.tools/${tool.name}.zip`;
    writeFileSync(archive, bytes);
    rmSync(`.tools/${tool.dir}`, { recursive: true, force: true });
    const r = spawnSync("unzip", ["-q", "-o", archive, "-d", `.tools/${tool.dir}`], {
      stdio: "inherit",
    });
    if (r.status) throw Error("Extraction failed");
    chmodSync(`.tools/${tool.dir}/${tool.executable}`, 0o755);
    continue;
  }
  if (tool.zip) {
    const archive = `.tools/${tool.name}.zip`;
    writeFileSync(archive, bytes);
    const r = spawnSync("unzip", ["-o", archive, "-d", ".tools/bin"], {
      stdio: "inherit",
    });
    if (r.status) throw Error("Extraction failed");
  } else writeFileSync(`.tools/bin/${tool.name}`, bytes);
  chmodSync(`.tools/bin/${tool.name}`, 0o755);
}
if (process.arch === "x64") {
  const { resolve } = await import("node:path");
  const { copyFileSync } = await import("node:fs");
  const buildDir = resolve(".tools/ffmpeg-macos-intel");
  const result = spawnSync("bash", ["scripts/ffmpeg-macos/build.sh", buildDir], {
    stdio: "inherit",
  });
  if (result.status !== 0) throw Error("Intel FFmpeg build failed");
  for (const name of ["ffmpeg", "ffprobe"])
    copyFileSync(`${buildDir}/out/${name}`, `.tools/bin/${name}`);
}
