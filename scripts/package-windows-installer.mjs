import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { buildRelease, run, stagePayload } from "./windows-payload.mjs";
import { releaseName } from "./release-names.mjs";
if (process.platform !== "win32" || !["x64", "arm64"].includes(process.arch))
  throw Error("Build on Windows x64 or ARM64.");
const makensis = join(
  process.env.LOCALAPPDATA ?? "",
  "tauri",
  "NSIS",
  "makensis.exe",
);
buildRelease();
// Let Tauri prepare its pinned NSIS tools on clean runners, then use our setup wrapper.
if (!existsSync(makensis)) {
  run(process.execPath, [
    "scripts/desktop.mjs",
    "build",
    "--bundles",
    "nsis",
    "--config",
    "src-tauri/tauri.windows.conf.json",
  ]);
}
if (!existsSync(makensis))
  throw Error("Tauri did not prepare the NSIS compiler");
const payload = resolve(".tools/installer/payload");
rmSync(payload, { recursive: true, force: true });
mkdirSync(payload, { recursive: true });
stagePayload(payload);
const { version } = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
);
const outDir = resolve("dist-installer");
mkdirSync(outDir, { recursive: true });
const outFile = join(outDir, releaseName("win32", process.arch, version));
if (existsSync(outFile)) unlinkSync(outFile);
run(makensis, [
  `/DPAYLOAD=${payload}`,
  `/DOUTFILE=${outFile}`,
  `/DICON=${resolve("src-tauri/icons/icon.ico")}`,
  `/DVERSION=${version}`,
  resolve("scripts/installer/YouGlishSetup.nsi"),
]);
console.log(`Created setup with install and portable options: ${outFile}`);
