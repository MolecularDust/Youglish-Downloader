const { execFileSync } = require("node:child_process");
const { existsSync } = require("node:fs");
const { join, resolve } = require("node:path");
const { getMakeNsisPath } = require("app-builder-lib/out/toolsets/windows");

exports.default = async ({ outDir, configuration }) => {
  const arch = process.arch;
  if (!["x64", "arm64"].includes(arch)) {
    throw new Error("Build Windows setup on native x64 or ARM64.");
  }
  const payload = join(
    outDir,
    arch === "x64" ? "win-unpacked" : "win-arm64-unpacked",
  );
  const product = configuration.productName;
  const executable = product + ".exe";
  if (!existsSync(join(payload, executable))) {
    throw new Error(`The native Windows payload is missing: ${payload}`);
  }
  const { version } = require("../package.json");
  const installer = join(
    outDir,
    `YouGlish-Downloader-Setup_${version}_Windows_${arch}.exe`,
  );
  const nsis = await getMakeNsisPath(configuration.toolsets?.nsis);
  execFileSync(
    nsis.path,
    [
      "/INPUTCHARSET",
      "UTF8",
      `/DPAYLOAD=${payload}`,
      `/DOUTFILE=${installer}`,
      `/DICON=${resolve("src-tauri/icons/icon.ico")}`,
      `/DVERSION=${version}`,
      `/DEXE=${executable}`,
      "/DPREVIOUS_EXE=YouGlish Downloader Electron.exe",
      // Keep the installed-app entry used by the earlier Windows setup.
      "/DUNINSTALL_ID=06fdec85-b1c9-558a-a552-6101af0e5ca4",
      resolve("scripts/installer/YouGlishSetup.nsi"),
    ],
    { env: { ...process.env, ...nsis.env }, stdio: "inherit" },
  );
  return [installer];
};
