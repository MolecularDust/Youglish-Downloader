<!-- languages:start -->
<div align="center">

<details>
<summary><b>🌐 Language · Idioma · Langue · Sprache · Язык · 语言 · 言語 · 언어 · भाषा · لغة</b></summary>
<br>

<table>
  <tr>
    <td align="center"><b>English</b></td>
    <td align="center"><a href="docs/i18n/README.ar.md">العربية</a></td>
    <td align="center"><a href="docs/i18n/README.bn.md">বাংলা</a></td>
    <td align="center"><a href="docs/i18n/README.zh-Hans.md">简体中文</a></td>
    <td align="center"><a href="docs/i18n/README.fil.md">Filipino</a></td>
  </tr>
  <tr>
    <td align="center"><a href="docs/i18n/README.fr.md">Français</a></td>
    <td align="center"><a href="docs/i18n/README.de.md">Deutsch</a></td>
    <td align="center"><a href="docs/i18n/README.hi.md">हिन्दी</a></td>
    <td align="center"><a href="docs/i18n/README.id.md">Bahasa Indonesia</a></td>
    <td align="center"><a href="docs/i18n/README.it.md">Italiano</a></td>
  </tr>
  <tr>
    <td align="center"><a href="docs/i18n/README.ja.md">日本語</a></td>
    <td align="center"><a href="docs/i18n/README.ko.md">한국어</a></td>
    <td align="center"><a href="docs/i18n/README.fa.md">فارسی</a></td>
    <td align="center"><a href="docs/i18n/README.pt-BR.md">Português (Brasil)</a></td>
    <td align="center"><a href="docs/i18n/README.ru.md">Русский</a></td>
  </tr>
  <tr>
    <td align="center"><a href="docs/i18n/README.es.md">Español</a></td>
    <td align="center"><a href="docs/i18n/README.te.md">తెలుగు</a></td>
    <td align="center"><a href="docs/i18n/README.th.md">ไทย</a></td>
    <td align="center"><a href="docs/i18n/README.tr.md">Türkçe</a></td>
    <td align="center"><a href="docs/i18n/README.vi.md">Tiếng Việt</a></td>
  </tr>
</table>

</details>

</div>
<!-- languages:end -->

# YouGlish Downloader

### 🎧 Hear it. Trim it. Keep the moment.

**Find any word or phrase in real speech, then save the exact clip.** YouGlish Downloader pairs the YouGlish pronunciation search with a desktop clipper, so you can search a phrase in the language and accent you choose, hear how people actually say it in context, and download just the moment you need.

- 🎓 **Language learners:** hear real people say it in real conversations, not just textbook recordings.
- 👩‍🏫 **Teachers:** build ready-to-play example clips for class, tailored to your lesson.
- 🔎 **Anyone hunting a phrase:** find where a phrase is spoken on YouTube, in the language you pick, and keep just that moment.

Download only content you own or have permission to download.

![YouGlish Downloader app: search a phrase, trim the clip, and add it to the download queue](docs/images/app-preview.webp)

A desktop fork of TubeCutter for manually finding speech examples with the official YouGlish widget. This project has its own app identifier and preferences.

## Download

- **Windows (x64 / ARM64):** [Download the latest release](https://github.com/MolecularDust/Youglish-Downloader/releases/latest). The setup includes both normal installation and portable mode; no separate ZIP is needed.
- **macOS (Apple silicon / Intel):** [Download the macOS release](https://github.com/MolecularDust/Youglish-Downloader/releases/latest). Choose the guided installer for Apple silicon or Intel, and follow its illustrated macOS security instructions.

For Linux, [download an Ubuntu 24.04 x64 or ARM64 archive](https://github.com/MolecularDust/Youglish-Downloader/releases/latest).

## Electron desktop runtime

`npm run desktop` now starts the Electron build with the existing React interface and a separate Rust media worker. It uses its own profile, preferences and YouTube session; existing Tauri app data is preserved. See [Electron setup, validation and remaining release work](docs/ELECTRON.md).

The macOS 0.3.3 installers use Electron on Apple silicon and Intel (macOS 13 or later). Windows and Linux downloads remain the existing 0.3.2 Tauri packages until those installers migrate. The complete Tauri version is preserved on `codex/tauri-backup`; `npm run desktop:tauri` retains its development path.

## Set up YouTube access

1. Open the app and click **Account & Settings**.
2. Under **YouGlish playback account**, click **1. Sign in to Google ↗**, then **2. Connect YouTube ↗**, and choose your channel if asked. Close the account window when you’re done. **Check playback ↗** plays a sample video to confirm it works.
3. Under **Subtitle and download authentication**, choose **App’s YouTube session** for **Download authentication**.

You’re ready to use YouGlish Downloader.

To use a browser you already have signed in to instead, choose it under **Download authentication**. On Windows, close that browser before you search: Chromium browsers lock their cookie file while they run, so the app’s own session is the reliable choice there. Only use your own account. Do not import or share anyone else’s cookies.

You can also keep **Anonymous**, but YouTube’s anti-bot checks are stricter for anonymous access, and some videos will fail.

## Use

Open `src-tauri/target/debug/bundle/macos/YouGlish Downloader.app` after building, or run `npm run desktop:tauri` for Tauri development. For Electron, follow [the migration setup](docs/ELECTRON.md).

1. Enter a search phrase, language, and optional accent, then Search. English with all accents is the default.
2. Browse and listen in YouGlish. Its selected sample caption fills File Name and stays there while playback continues.
3. Edit File Name to a phrase from that video's subtitles. Click **Look Up** or press Enter. Editing or leaving the field does not start a lookup. The button displays a spinner until matching succeeds or fails. This text is also the output filename (the container supplies the extension).
4. Supplied subtitles are preferred. Only original, untranslated automatic captions are used as fallback. Matching ignores case, punctuation, and apostrophe style; it spans adjacent cues and suppresses overlapping rolling text.
5. Video selection first defaults In/Out to zero and the full video duration. One lookup match sets In/Out to the containing subtitle segment boundaries, without padding. Multiple matches require choosing an occurrence; no match leaves the existing timings unchanged. These are subtitle boundaries, not word-level acoustic alignment.
6. Use the matching mini arrows to change either boundary or the length by exactly one second. Reset restores the whole video and clears invalid input text and validation errors. Invalid boundaries are rejected. You can still edit timestamps directly, type a Length (the padded clip length shown in the field; Out is adjusted to match), drag the timeline, or use Preview selection.
7. Preview selection temporarily switches the widget area to the inherited YouTube player for accurate seeking. Back to YouGlish results returns to browsing. Set In/Set Out require this preview because YouGlish does not expose a documented absolute playhead time.
8. Download settings are collapsed initially. The default resolution is the highest available at or below 1080p. At download time a 1080p request also permits lower available source resolutions. Other selected resolutions remain exact.
9. Choose a destination and add the selection to the inherited sequential download queue. Precise Cut, pause/resume/cancel/retry, subtitle embedding, and Finder reveal are retained.

Account & Settings defaults to anonymous. Installed supported browsers are detected in normal macOS application locations. Selecting one lets yt-dlp read its local cookie store for subtitles/downloads; cookies are not injected into YouGlish or stored in settings. The widget uses its own WebView session. App preferences and queue identity are separate from TubeCutter.

## Language

The app's interface is available in English and 19 other languages: Arabic, Bengali, Chinese (Simplified), Filipino, French, German, Hindi, Indonesian, Italian, Japanese, Korean, Persian, Portuguese (Brazil), Russian, Spanish, Telugu, Thai, Turkish and Vietnamese. It follows your system's language by default. To choose another, open **Account & Settings → Language**; the choice applies at once and is remembered. Arabic and Persian lay out right to left.

Translations are maintained in `src/locales/<code>.json`, with the English text as the key. See [localization notes](docs/LOCALIZATION.md) for how to add or correct a translation.

## Development

`npm run build`, `npm test`, and `npm run lint` check the frontend. `npm run desktop` launches the native development app. `node scripts/desktop.mjs build --debug --bundles app --config src-tauri/tauri.dev-bundle.conf.json` makes a local evaluation bundle.

The Rust toolchain version is pinned in `rust-toolchain.toml`; `rustup` installs it on first use. The `.app` includes yt-dlp, FFmpeg, FFprobe, Deno, and certificate resources. It is a local development build, not a notarized distribution release. Do not use the upstream release signing instructions or artifact hashes as verification of this fork. See `docs/PHONETIC_FORK_STATUS.md` for actual checks and limitations.

## Playback and release packaging

If the embedded player asks you to sign in although **Check playback** works, use **Play in app window ↗** beneath the selected video. It uses the same persistent YouTube window as the working account test. After Look Up, it opens at the padded In point; before timing lookup it opens the selected video's beginning. This is first-party playback, not an inline replacement for the widget's precise-preview controls.

Release downloads use one OS-labelled naming scheme: Windows setup executables, guided macOS installer disk images, and Linux archives, each for its architecture. Windows portable mode is selected inside setup; separate portable ZIPs are not published. Both Mac release jobs call the illustrated installer builder, including its Privacy & Security shortcut. Installer layout is generated without Finder automation so hosted runners produce the same result.

## Integration references

- YouGlish widget API: https://youglish.com/api/doc/js-api
- YouTube Terms: https://www.youtube.com/t/terms
- Google Privacy Policy: https://policies.google.com/privacy

YouGlish requires explicit permission for commercial API/widget use. No permission has been obtained or request sent. The widget remains attributed and its built-in controls remain visible. This fork does not automate search-result harvesting or make phonetic selection decisions.

## Working across Mac and Windows

Use GitHub as the shared source repository. Clone it on each computer, pull before starting work, and commit/push when finished. Downloads, cookies, local settings, dependencies, toolchains, and build output are intentionally excluded. Configure your download folder and authentication separately on each machine.

For a fresh checkout:

```sh
npm ci
npm run build
npm test
npm run lint
```

These commands check the shared frontend on either platform. Native builds also require Rust and the operating system dependencies described in [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

On an Apple Silicon Mac, fetch and prepare the pinned media tools before making a native bundle:

```sh
node scripts/install-tools.mjs
npm run prepare:sidecars
npm run desktop
```

Run native unit tests with `cargo test --manifest-path src-tauri/Cargo.toml`. Debug builds fall back to yt-dlp/FFmpeg found on `PATH` and print a warning when they do; release bundles use only the pinned sidecars.

**Windows:** build the setup with `npm run package:windows-installer`. It includes normal installation and portable mode in one executable, with pinned media tools and the app-local runtime. See [Windows instructions](docs/WINDOWS.md). macOS packaging commands remain macOS-only.

## Agent collaboration

For concurrent development or an independent review, start with [collaboration instructions](docs/COLLABORATION.md) and [AGENTS.md](AGENTS.md). Each agent uses a separate branch and working folder. Return changes using the [handoff template](docs/HANDOFF_TEMPLATE.md).

## App-session cookies

With "App’s YouTube session" selected, a Netscape cookie file is written to `sessions/` inside the app’s private cache folder (mode 0600 on macOS) immediately before each Look Up, Analyze or download, and deleted when that yt-dlp run ends. Queued downloads hold no cookie file; they take a fresh snapshot when they start. Files left by a crash or force-quit are removed the next time the app starts, as are stale `.tubecutter-<pid>-*.partial` staging folders in the saved destination. Windows file protection relies on the user-profile folder’s default permissions and has not been tested.
