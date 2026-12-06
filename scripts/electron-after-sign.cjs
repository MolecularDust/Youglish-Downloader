const { spawnSync } = require("node:child_process");
const { join } = require("node:path");
exports.default = async (context) => {
  if (context.electronPlatformName !== "darwin") return;
  const app = join(
    context.appOutDir,
    `${context.packager.appInfo.productFilename}.app`,
  );
  const result = spawnSync(
    "codesign",
    ["--verify", "--deep", "--strict", app],
    { stdio: "inherit" },
  );
  if (result.status !== 0)
    throw new Error("Electron bundle signature verification failed");
};
