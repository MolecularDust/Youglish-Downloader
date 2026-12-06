# Electron desktop runtime

Electron 45.6.1 runs the existing React interface in bundled Chromium. The download queue, validation, subtitle matching support, metadata cache, media verification and staged publication reuse the Rust engine. A headless `youglish-worker` binary replaces the Tauri host for this build; it has no Tauri/WebView dependencies.

## Build and run

Use Node 24, npm and the pinned Rust toolchain from `rust-toolchain.toml` on the target operating system/architecture. Build native tools on that system. Start from the repository root:

```sh
npm ci
node scripts/install-tools.mjs
npm run prepare:sidecars
npm run desktop
```

The Electron development command builds the worker and frontend before launching; restart it to pick up source edits. It does not use a Vite development server. `npm run desktop:tauri` retains the previous development workflow.

```sh
npm run build:worker       # debug media worker only, no browser or media-tool staging
npm run build:electron     # release media worker, staged pinned tools, frontend
npm run package:electron -- --dir
```

The unpacked macOS preview is `dist-electron/mac-arm64/YouGlish Downloader Electron.app` on Apple silicon (`mac` on Intel). Windows builds wrap the native unpacked payload in the guided NSIS installer; `--dir` produces `dist-electron/win-unpacked` for local checks. The Windows CRT staging shares the existing Windows payload implementation and requires Visual Studio redistributables. These are native builds: passing an architecture flag does not cross-compile the worker or media tools. Linux Electron media packaging is not implemented.

`YOUGLISH_TOOL_CACHE` can point at an existing checkout's `.tools` folder on the same OS/architecture. Staging then reads its prepared `src-tauri/binaries`, `src-tauri/yt-dlp-macos` and tool manifest, verifies executable hashes, and copies them into this checkout's ignored `.tools/electron/media`. It never uses that checkout's application/profile or changes its files. Normal builds use the current checkout's prepared tools.

## Guided macOS installers

`npm run package` now builds the Electron app, verifies signatures, runs disposable-profile startup and account-navigation checks, and wraps the result in the existing illustrated PKG/DMG installer. Apple silicon and Intel are built natively. The installer derives its CPU architecture and minimum macOS version from the actual payload; Electron 45.6.1 requires macOS 13.0. It refuses to overwrite a running copy instead of terminating it. The installed filename remains `/Applications/YouGlish Downloader.app`; the Electron profile identifier is unchanged, so previous Electron sign-ins remain available.

Outputs are under `src-tauri/target/release/bundle/installer/`, retaining the existing release naming convention. `npm run package:tauri` retains the old macOS build path. The earlier Tauri release and `codex/tauri-backup` branch remain available for older macOS systems.

Release 0.3.3 updates macOS only. Its release notes link to the current Windows download in 0.3.2 without copying, replacing, or restoring other platform assets. Windows/Linux package scripts remain Tauri pending their separate migration.

## Profiles and authentication

The preview has the independent identifier `com.mike.phoneticcutter.electron`. It stores Chromium data and backend settings under that identifier in Electron's app-data directory. Tauri preferences and WebView cookies are not imported. On Windows, adding `portable.marker` beside the Electron executable selects `Data/Electron` beside it. Windows setup offers **Install normally** and **Portable**. Portable setup asks for a destination and writes no Start menu shortcut or uninstall entry. Silent portable installs use `/S /PORTABLE=1 /D=<folder>` with `/D` last.

The local interface and first-party account window share `persist:youglish`. Account windows have no preload or Node access. IPC accepts only the local interface's exact top-level frame and an explicit command allowlist. The local interface uses a secure custom protocol with a CSP. Remote content keeps Chromium's security settings and denied device permissions.

For **App’s YouTube session**, the worker asks Electron for a fresh YouTube-only cookie snapshot over private inherited stdio at preflight and operation start. Cookies never travel through renderer IPC or logs. Chromium cookie domain scope is preserved. The existing private temporary-file guard, startup stale-file sweep and cleanup remain in use. No real credentials are used by tests.

Media processes never inherit the worker's stdin. Shutdown closes that pipe, stops the queue, cancels all tracked media process groups/jobs (including caption and post-processing workers), and removes active staging/session files. Windows retains the existing kill-on-close Job Objects.

## Validation

```sh
npm run lint
npm test
npm run build
npm run test:packaging
npm run build:worker
npm run test:electron
cargo test --manifest-path src-tauri/Cargo.toml --no-default-features --features electron-worker
cargo clippy --manifest-path src-tauri/Cargo.toml --no-default-features --features electron-worker --all-targets
cargo test --manifest-path src-tauri/Cargo.toml
```

The two Rust shell features are alternatives: use `--no-default-features --features electron-worker` for the worker. Plain Cargo commands use `tauri-shell`.

After staging tools, local smoke tests always create a fresh disposable profile and delete it on exit:

```sh
node scripts/smoke-electron.mjs
node scripts/smoke-electron.mjs "dist-electron/mac-arm64/YouGlish Downloader Electron.app/Contents/MacOS/YouGlish Downloader Electron"
```

Set `YOUGLISH_ELECTRON_NETWORK_SMOKE=1` for a public, signed-out YouGlish search and playback check. Set `YOUGLISH_ELECTRON_SCREENSHOT` to a local PNG destination to capture the result. `YOUGLISH_MEDIA_TEST=1 npm run test:electron` additionally runs the macOS offline integration test with synthetic video/audio, a fixture extractor and the pinned FFmpeg/FFprobe. It checks publication, duration/streams, fresh session callbacks, keep-both confirmation, and temporary-file cleanup. It downloads no real media.

Shared CI runs worker tests on Windows and macOS with the existing native test matrix. Full Electron package/runtime checks remain manual until platform acceptance is complete.

## Account-window connection fix

The account navigation allowlist includes the exact `accounts.youtube.com` host used by Google's YouTube session handoff. Blocking that redirect previously left the account window blank before a page committed. The filter applies to top-level account navigation; subframe redirects retain Chromium's normal policy. Remote windows still have no preload or Node privileges.

Blocked top-level destinations, page-load failures and renderer failures show a static explanation instead of silently leaving a white window. The explanation contains no redirect paths, query strings, provider errors or cookie data. Retrying from Account & Settings reuses the same persistent session.

Run the Chromium regression fixture with `node node_modules/electron/cli.js electron/fixtures/account-navigation.mjs`. It intercepts all HTTPS requests inside a disposable session and uses synthetic Google → YouTube redirects. It checks the handoff, session reuse, renderer isolation and visible blocked/network failures without credentials or live provider traffic. The fixture is excluded from packaged apps. This establishes navigation behavior; a user must still confirm the actual signed-in provider flow.

To build a correction without replacing an earlier bundle, use `npm run package:electron -- --dir --config.directories.output=dist-electron/connection-fix`. Quit the earlier version before opening the corrected one; both use the same persistent Electron profile.

## Release gates

The corrected Electron app, including Google → YouTube connection, was confirmed working by the user on Apple silicon. Intel macOS gets native package/startup checks in CI; that does not establish interactive Intel account behavior. Windows/Linux Electron runtime and installer acceptance remain separate work. The app does not spoof browser identity or bypass account restrictions.

The macOS preview is ad-hoc signed, without notarization or hardened runtime on Electron itself. Ad-hoc Electron frameworks have no Team ID: enabling library validation prevents launch. The preview keeps the main app free of the library-validation exception; a production Developer-ID build must enable hardened runtime and complete notarization. Electron/V8 receives a JIT entitlement. Media executables retain hardened runtime without JIT; only the separate yt-dlp Python executable receives the existing repository's library-validation exception. Production signing and update/release workflows remain future work.

The pinned electron-builder dependency currently brings moderate development-tool advisories through glob/minimatch. Compatible audit fixes have been applied and tar is overridden to patched 8.1.3. No high/critical advisories remained at validation time. Recheck before release; do not blindly force a builder downgrade.

macOS publication uses the guided Electron installer. Windows/Linux release scripts retain Tauri. Preserve the fallback branch and the independent Electron application identifier.
