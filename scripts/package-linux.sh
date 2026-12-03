#!/usr/bin/env bash
set -euo pipefail

case "$(uname -m)" in
  x86_64)
    arch=x86_64
    downloader=yt-dlp_linux
    downloader_sha=249ddb058234276bc449b9cd9492aad9f133bda5923c61a9e39983ae114ef17d
    deno_sha=e890975bc2549807bbcc0b584ffafda72cc7c93349dd99c80483dd784f6c4609
    ffmpeg_arch=linux64
    ffmpeg_sha=80dd8d02de9b21326423488b3462cb670025a3d55cf20cdec9d8766c88780da8
    ;;
  aarch64)
    arch=aarch64
    downloader=yt-dlp_linux_aarch64
    downloader_sha=fb847a2e4a9ddc8cf5fcfb4bb7f42ba8969ecf72068def0278074f9d300bd13c
    deno_sha=d49596c20b9788cf8f5d8ddf644103d4bde56ed239753f0bdb92ba9361d51905
    ffmpeg_arch=linuxarm64
    ffmpeg_sha=0ec96c1a3e8d09f12d3728ae49b1a7b074b10394bb2376a515b44af51f74991e
    ;;
  *) echo "Unsupported Linux architecture" >&2; exit 1 ;;
esac

version=$(node -p "require('./package.json').version")
mkdir -p .tools dist-linux
stage=$(mktemp -d .tools/linux-package-XXXXXX)
payload="$stage/YouGlish Downloader"
mkdir -p "$payload/bin" "$payload/Resources/resources"

download() {
  local url=$1 checksum=$2 destination=$3
  curl --fail --silent --show-error --location --retry 2 "$url" --output "$destination"
  printf '%s  %s\n' "$checksum" "$destination" | sha256sum --check
}

download "https://github.com/yt-dlp/yt-dlp/releases/download/2026.11.23/$downloader" \
  "$downloader_sha" "$payload/bin/yt-dlp"
deno_archive="deno-$arch-unknown-linux-gnu.zip"
download "https://github.com/denoland/deno/releases/download/v2.9.8/$deno_archive" \
  "$deno_sha" "$stage/$deno_archive"
unzip -q "$stage/$deno_archive" deno -d "$payload/bin"

ffmpeg_archive="ffmpeg-N-129461-ga2c031c450-$ffmpeg_arch-gpl.tar.xz"
download "https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/autobuild-2026-12-02-15-56/$ffmpeg_archive" \
  "$ffmpeg_sha" "$stage/$ffmpeg_archive"
tar -xJf "$stage/$ffmpeg_archive" --strip-components=2 -C "$payload/bin" \
  "${ffmpeg_archive%.tar.xz}/bin/ffmpeg" "${ffmpeg_archive%.tar.xz}/bin/ffprobe"

chmod 755 "$payload/bin/yt-dlp" "$payload/bin/deno"
"$payload/bin/yt-dlp" --version
"$payload/bin/deno" --version
"$payload/bin/ffmpeg" -version
"$payload/bin/ffprobe" -version

node scripts/desktop.mjs build --no-bundle --config '{"bundle":{"targets":["deb"]}}'
install -m 755 src-tauri/target/release/video-downloader "$payload/bin/video-downloader"
cp src-tauri/resources/cacert.pem "$payload/Resources/resources/"
cp -r LICENSE LICENSES "$payload/"
if [[ ${CI:-} == true ]]; then
  status=0
  XDG_CONFIG_HOME="$PWD/$stage/config" XDG_CACHE_HOME="$PWD/$stage/cache" \
    GDK_BACKEND=x11 WEBKIT_DISABLE_COMPOSITING_MODE=1 \
    timeout 10s dbus-run-session -- xvfb-run -a "$payload/bin/video-downloader" || status=$?
  if [[ $status != 124 ]]; then
    echo "Desktop smoke test exited unexpectedly ($status)" >&2
    exit 1
  fi
fi
cat > "$payload/README.txt" <<'EOF'
Run bin/video-downloader from this extracted folder.
Requires a desktop session with GTK 3 and WebKitGTK 4.1.
On Ubuntu 24.04, install libgtk-3-0t64 and libwebkit2gtk-4.1-0.

FFmpeg binaries and corresponding source information:
https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/tag/autobuild-2026-12-02-15-56
EOF
tar -czf "dist-linux/$(node scripts/release-names.mjs linux "$arch" "$version")" -C "$stage" "YouGlish Downloader"
