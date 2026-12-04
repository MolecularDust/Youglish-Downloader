# Windows builds and portable use

Windows x64 and ARM64 are supported on the shared codebase. One setup executable per architecture provides normal installation and portable mode on Windows 11 x64 and ARM64.

## Status

Tested on Windows 11 ARM64 and x64:

- All 40 native Rust unit tests pass on `aarch64-pc-windows-msvc` and `x86_64-pc-windows-msvc`.
- Portable ZIP and NSIS setup installer packages build cleanly for both architectures with pinned media sidecars and bundled app-local MSVC CRT DLLs.
- On Windows 11 x64: Anonymous metadata, caption lookup, and remote segment downloads pass, including a Fast Cut download through the native queue; Opera cookie extraction and a precise segment download pass when Opera is closed.

Not yet tested: authenticated caption retrieval, private or account-restricted videos, a clean Windows VM without development tools, a real USB FAT/exFAT volume, the GUI overwrite dialog, subtitle embedding, and installing or uninstalling the NSIS build. The binaries are unsigned.

Two earlier failures were resolved:

- An apparent HTTP 429 was a misclassified FFmpeg exit code (`4294957242`, which is -10054, a connection reset). Only explicit HTTP status markers are now treated as HTTP errors.
- Remote segment downloads reset because yt-dlp's FFmpeg step didn't receive the Windows manual proxy that metadata requests used. The app now forwards an unambiguous manual HTTP proxy explicitly.
- Look Up took about 23 s in a normal desktop session, but 4 s from a shell with proxy variables set. With only `--proxy`, part of yt-dlp's pipeline connected directly and waited for timeouts. The app now also passes the proxy to yt-dlp as `HTTP_PROXY`, `HTTPS_PROXY` and `NO_PROXY`, and Look Up takes about 6 s.

## Development prerequisites

Use Node.js 24 LTS (or Node.js 22+ ARM64 on Windows ARM64), Rust with the `x86_64-pc-windows-msvc` or `aarch64-pc-windows-msvc` toolchain, Visual Studio C++ Build Tools (Desktop C++ workload, MSVC and Windows SDK, including ARM64 build tools if targeting ARM64), and system WebView2. The launch script discovers the usual user Cargo installation even when a shell's PATH predates Rust installation. Tauri prerequisites: https://v2.tauri.app/start/prerequisites/#windows .

From the repository root:

```powershell
npm ci
node scripts/install-tools.mjs
npm run prepare:sidecars
npm run build
npm test
npm run lint
cargo test --manifest-path src-tauri/Cargo.toml
npm run desktop
```

The scripts dispatch to Windows implementations on win32; the Apple Silicon installer, sidecar signing, and macOS packaging are unchanged. Both Windows x64 and ARM64 are supported natively; other architectures are rejected explicitly.

## Setup installer (recommended for users)

```powershell
npm run package:windows-installer
```

This creates `dist-installer/YouGlish-Downloader_0.3.2_Windows_x64_Setup.exe` (on x64) or `dist-installer/YouGlish-Downloader_0.3.2_Windows_ARM64_Setup.exe` (on ARM64). The setup asks the user to choose one of two options:

- **Install normally:** installs to `%LOCALAPPDATA%\Programs\YouGlish Downloader` with a Start menu shortcut and an entry in Apps & features. No administrator rights are needed. Uninstalling removes the program but not the user's settings and caches in AppData.
- **Portable:** copies the program into `Documents\YouGlish Downloader Portable` (or a folder the user chooses). It writes `portable.marker`, so settings and caches stay beside the program. Nothing is added to the Start menu or registry.

Silent options for scripted installs: `Setup.exe /S` installs normally, and `Setup.exe /S /PORTABLE=1 /D=<folder>` makes a portable copy in that folder.

The setup doesn't install WebView2. Windows 11 includes it; a machine without it needs the runtime installed first.

Separate portable ZIPs are not published; choose Portable inside setup.

## Redistribution

The binaries are unsigned evaluation builds. Public redistribution still requires the complete corresponding source and license notices for the bundled GPL tools, as described in [DEPENDENCIES.md](DEPENDENCIES.md).
