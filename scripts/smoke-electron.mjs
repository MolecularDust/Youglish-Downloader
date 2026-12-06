// Runs only against a new disposable profile; a running installed app is untouched.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const profile = mkdtempSync(join(tmpdir(), "youglish-electron-smoke-"));
const packaged = process.argv[2];
const child = spawn(packaged || require("electron"), packaged ? [] : ["."], {
  stdio: "inherit",
  env: {
    ...process.env,
    YOUGLISH_ELECTRON_SMOKE: "1",
    YOUGLISH_ELECTRON_PROFILE: profile,
  },
});
child.on("error", () => {
  rmSync(profile, { recursive: true, force: true });
  process.exitCode = 1;
});
child.on("exit", (code) => {
  rmSync(profile, { recursive: true, force: true });
  process.exitCode = code ?? 1;
});
