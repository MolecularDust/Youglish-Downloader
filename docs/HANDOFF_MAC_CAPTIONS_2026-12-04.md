# macOS caption failure handoff — 2026-12-04

- Task: diagnose the generic caption-request failure reported on macOS after the Windows fixes.
- Repository: https://github.com/MolecularDust/Youglish-Downloader
- Original base: `bffb13154a7f979762bd74cd8c56ac9b28de6317`
- Branch: `codex/youglish-mac-release-fixes`
- Caption implementation commit: `19db10365dec611255581426a4844fba2d7c01fb`.
- PR: https://github.com/MolecularDust/Youglish-Downloader/pull/25
- This handoff is a documentation follow-up to the implementation commit.

## Windows handoff evidence

No separate Windows-chat handoff was available in the connected chats. The shared source does contain PR #22, including `d7d3a762aaf3c1475b429b5ea9796416a375c0a0` (caption lookup without downloadable media formats), the newer pinned yt-dlp, and the native overwrite-result fix. These changes were already present in the Mac build; they were not lost in synchronization.

## Demonstrated Mac defect and fix

The installed macOS yt-dlp 2026.11.23 loaded metadata, then failed subtitle requests with curl error 6: host resolution / DNS-server contact failure. The app reduced that to the generic “Caption request: Media operation failed…” dialog. Anonymous probes reproduced it on the Windows-tested public sample and the then-selected public video. Forcing IPv4 did not resolve it.

The pinned YouTube extractor attaches `impersonate: true` to subtitle tracks, selecting curl_cffi despite the app's existing `prefer-legacy-http-handler` option. The bundled Mac adapter removes that transport hint only from supplied and automatic subtitle formats, allowing the existing urllib preference and system resolver to handle those requests. URLs, headers, cookies, proxies, TLS verification, media formats and upstream errors are preserved. No retry or alternate-network workaround was added.

Only the app-bundled adapter directory is loaded on macOS. Release and development resource maps include it; macOS packaging runs the adapter regression tests. Windows and Linux do not load this adapter. DNS failures now have a specific, localized error instead of the generic dialog. The Mac manifest records the already-pinned 2026.11.23 runtime.

References: https://github.com/yt-dlp/yt-dlp/blob/2026.11.23/yt_dlp/extractor/youtube/_video.py and https://github.com/yt-dlp/yt-dlp#developing-plugins .

## Validation

Platform actually exercised: Apple Silicon macOS 27.2.1; Node 24.22.0, npm 11.19.1, Rust 1.99.1, system Python 3.9 for adapter/layout tests, bundled Python 3.14.7 for yt-dlp.

- `python3 -m unittest discover -s tools/tests`: 3 passed. Checks subtitle-only changes, unchanged media/header data, missing-caption handling and error propagation without retries.
- `cargo test --manifest-path src-tauri/Cargo.toml`: 43 passed, one network test ignored by default.
- Explicit `cargo test --manifest-path src-tauri/Cargo.toml public_caption_workflow -- --ignored --nocapture`: passed on the default Windows-tested public sample, returning 117 timed cues; identity, finite cue timings and temporary-file cleanup checked.
- `npm test`: 65 passed.
- `npm run test:packaging`: 4 passed.
- `npm run build`, `npm run lint`, `npm run i18n:check` and `npm run readme:check`: passed; 248 messages in 19 translated locales and 20 README languages synchronized.
- `npm run package` with the installed Xcode SDK: signed app and guided yellow-icon DMG built; signatures and DMG checksums verified.
- Installed `/Applications/YouGlish Downloader.app` was updated while closed, then reopened. Its executable matches the rebuilt bundle. Its signature still verifies after loading the adapter. Existing app authentication/profile was retained.
- Live app search for “halo effect”: caption worker completed successfully in about six seconds using the existing app session. Download queue remained empty; no video downloads were started.

## Remaining limits and failed checks

The selected YouGlish caption and a shorter “halo effect” query returned **No subtitle match** after successful retrieval; timing selection for that sample is not established by this fix. Do not describe that manual timing check as passed. An early diagnostic asserted that a different selected video must contain the screenshot's words; that assumption was invalid and the network check now validates video identity and usable cue timings instead.

A separate validation request encountered a closed secure connection, and a later anonymous subtitle check returned HTTP 429. Further YouTube requests were stopped. Network/rate-limit failures can still occur and are not bypassed.

The embedded YouTube sign-in challenge is a separate unresolved issue. The earlier **Play in app window** fallback works in the first-party session; this caption fix does not repair Safari/WebKit embedded authentication.

The previous packaging commit `7d955a5626f9ebe9f2122fb32150f89dd7bf6a54` passed all six native package jobs plus shared frontend/Windows native checks. Follow-up CI must be checked for this caption commit and its documentation follow-up before merging or releasing; Windows, Intel macOS and Linux were not run locally for this change.

## Runtime and continuation

The new 0.3.2 app is running from Applications with the existing account. The test filename is “halo effect”; no downloads were queued. No credentials, cookie values, profile files, signed media URLs or build artifacts were committed. Diagnostics contain allowlisted fields only.

The previous app was backed up at `/private/tmp/YouGlish-before-caption-fix.app`. A root-owned previous bundle remains at `/Applications/.YouGlish Downloader.caption-previous.app`; ordinary-user cleanup could not remove it. This hidden previous copy is not the running app. Do not touch the user's account/profile to remove it.

The original main checkout and its untracked `Claude/` directory remain untouched. Merge/publication approval for PR #25 is still pending; neither main nor the public releases have been changed. Continue with PR CI and an authorized release. For the remaining timing mismatch, compare the selected video's actual caption text with the YouGlish text after rate limits have cleared; do not make repeated requests while YouTube returns 429.
