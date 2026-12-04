import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function releaseName(platform, architecture, version) {
  if (!/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version))
    throw Error("Invalid release version");
  const arch = { arm64: "ARM64", aarch64: "ARM64", x64: "x64", x86_64: "x64" }[
    architecture
  ];
  if (!arch) throw Error("Unsupported release architecture");
  const prefix = `YouGlish-Downloader_${version}`;
  if (platform === "darwin")
    return `${prefix}_macOS_${arch === "ARM64" ? "Apple-Silicon" : "Intel"}_Installer.dmg`;
  if (platform === "win32") return `${prefix}_Windows_${arch}_Setup.exe`;
  if (platform === "linux") return `${prefix}_Linux_${arch}.tar.gz`;
  throw Error("Unsupported release platform");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { version } = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  );
  console.log(
    releaseName(process.argv[2], process.argv[3], process.argv[4] ?? version),
  );
}
