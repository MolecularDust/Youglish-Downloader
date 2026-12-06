import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { releaseName } from "./release-names.mjs";

test("six desktop downloads identify OS and architecture without portable duplicates", () => {
  const names = ["darwin", "win32", "linux"].flatMap((os) =>
    ["arm64", "x64"].map((arch) => releaseName(os, arch, "0.3.2")),
  );
  assert.equal(new Set(names).size, 6);
  assert(names.every((name) => /_(macOS|Windows|Linux)_/.test(name)));
  assert(names.every((name) => !/portable/i.test(name)));
  assert.equal(
    releaseName("darwin", "aarch64", "0.3.2"),
    "YouGlish-Downloader_0.3.2_macOS_Apple-Silicon_Installer.dmg",
  );
  assert.equal(
    releaseName("darwin", "x86_64", "0.3.2"),
    "YouGlish-Downloader_0.3.2_macOS_Intel_Installer.dmg",
  );
  assert.equal(
    releaseName("win32", "x64", "0.3.2"),
    "YouGlish-Downloader_0.3.2_Windows_x64_Setup.exe",
  );
});
test("invalid platforms, architectures and versions cannot become asset paths", () => {
  assert.throws(() => releaseName("other", "x64", "0.3.2"));
  assert.throws(() => releaseName("darwin", "other", "0.3.2"));
  assert.throws(() => releaseName("darwin", "x64", "../0.3.2"));
});
test("CI ships the custom setup with portable choice and the guided Mac installer", () => {
  const workflow = readFileSync(
    new URL("../.github/workflows/packages.yml", import.meta.url),
    "utf8",
  );
  assert(!workflow.includes("npm run package:portable"));
  assert(workflow.includes("npm run package:windows-installer"));
  assert(workflow.includes("dist-installer/*.exe"));
  assert(workflow.includes("bundle/installer/*.dmg"));
  const setup = readFileSync(
    new URL("./installer/YouGlishSetup.nsi", import.meta.url),
    "utf8",
  );
  assert(setup.includes('StrCpy $Mode "portable"'));
  const mac = readFileSync(
    new URL("./package-macos.mjs", import.meta.url),
    "utf8",
  );
  assert(mac.includes("tools/installer/make_installer.sh"));
  assert(mac.includes('"scripts/electron.mjs"'));
  assert(!mac.includes('"scripts/desktop.mjs"'));
});

test("Mac installer pins the classic yellow package icon across build hosts", () => {
  const icon = readFileSync(
    new URL("../tools/installer/assets/classic-package.png", import.meta.url),
  );
  assert.equal(
    createHash("sha256").update(icon).digest("hex"),
    "f615a60edd2ecce68283de07883cabdfdf715e9306e7f650e319c6080e7bf7c2",
  );
  const installer = readFileSync(
    new URL("../tools/installer/make_installer.sh", import.meta.url),
    "utf8",
  );
  assert(installer.includes('BOX="$HERE/assets/classic-package.png"'));
  assert(!installer.includes("/System/Library/CoreServices/Installer.app"));
});

test("Mac installer derives architecture and minimum OS from its payload and never kills the app", () => {
  const installer = readFileSync(
    new URL("../tools/installer/make_installer.sh", import.meta.url),
    "utf8",
  );
  const distribution = readFileSync(
    new URL("../tools/installer/pkg/distribution.xml", import.meta.url),
    "utf8",
  );
  const preinstall = readFileSync(
    new URL("../tools/installer/pkg/scripts/preinstall", import.meta.url),
    "utf8",
  );
  assert(installer.includes("LSMinimumSystemVersion"));
  assert(installer.includes("lipo -archs"));
  assert(distribution.includes('hostArchitectures="@HOST_ARCH@"'));
  assert(distribution.includes('min="@MIN_MACOS@"'));
  assert(!preinstall.includes("pkill"));
  assert(!preinstall.includes("kill -"));
  assert(preinstall.includes("exit 1"));
});
