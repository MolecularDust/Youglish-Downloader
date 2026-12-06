const { spawnSync } = require("node:child_process");
const { join } = require("node:path");
exports.default = async (context) => {
  if (context.electronPlatformName !== "darwin") return;
  const resources = join(
    context.appOutDir,
    `${context.packager.appInfo.productFilename}.app`,
    "Contents",
    "Resources",
  );
  const sign = (file, entitlement) => {
    const result = spawnSync(
      "codesign",
      [
        "--force",
        "--options",
        "runtime",
        ...(entitlement ? ["--entitlements", entitlement] : []),
        "--sign",
        "-",
        file,
      ],
      { stdio: "inherit" },
    );
    if (result.status !== 0) throw new Error("Media worker signing failed");
  };
  // Preserve the existing yt-dlp-only Python library validation exception. The Electron app,
  // Chromium helpers and media worker do not receive that exception.
  sign(
    join(resources, "media/yt-dlp/yt-dlp_macos"),
    join(context.packager.projectDir, "src-tauri/yt-dlp.entitlements.plist"),
  );
  for (const name of ["ffmpeg", "ffprobe", "deno"])
    sign(join(resources, "media/bin", name));
  sign(join(resources, "worker/youglish-worker"));
};
