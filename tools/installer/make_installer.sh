#!/bin/bash
# Makes the installer disk image for YouGlish Downloader:
#
#     tools/installer/make_installer.sh [path/to/YouGlish Downloader.app]
#
# Output: src-tauri/target/release/bundle/installer/YouGlish-Downloader_<version>_macOS_<architecture>_Installer.dmg
#
# The app is signed ad hoc and not notarized (that takes a paid Apple Developer ID), so macOS blocks an app that was
# downloaded. An app put in place by Installer is not marked "downloaded from the internet", so the way round is an
# installer package that puts the app in /Applications and opens it. The package itself is unsigned and is blocked
# once; the disk image around it shows how to let it through: its window has the steps, the package, and a blue tile
# that opens the Privacy & Security page of System Settings, where "Open Anyway" is.
#
# The window's picture comes from tools/installer/render_dmg_background.swift and its text from
# tools/installer/pkg/text/en.json (the d_* keys; the installer's own pages come from the same file). The window layout and Settings alias are generated directly, including on CI, without Finder automation.
set -euo pipefail
cd "$(dirname "$0")/../.."

case "$(uname -m)" in
  arm64|aarch64) ELECTRON_DIR=mac-arm64 ;;
  x86_64) ELECTRON_DIR=mac ;;
  *) echo "Unsupported Mac architecture" >&2; exit 1 ;;
esac
APP="${1:-dist-electron/$ELECTRON_DIR/YouGlish Downloader Electron.app}"
[ -d "$APP" ] || { echo "No app at $APP. Build it first (npm run package)." >&2; exit 1; }
codesign --verify --deep --strict "$APP" || { echo "The app's signature is not valid." >&2; exit 1; }
VERSION="$(python3 -c 'import json; print(json.load(open("package.json"))["version"])')"
EXECUTABLE="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$APP/Contents/Info.plist")"
MIN_MACOS="$(/usr/libexec/PlistBuddy -c 'Print :LSMinimumSystemVersion' "$APP/Contents/Info.plist" 2>/dev/null || echo 11.0)"
case "$(/usr/bin/lipo -archs "$APP/Contents/MacOS/$EXECUTABLE")" in
  arm64) ARCH=arm64; HOST_ARCH=arm64; CPU_LABEL="Apple silicon" ;;
  x86_64) ARCH=x64; HOST_ARCH=x86_64; CPU_LABEL="Intel" ;;
  *) echo "Expected a native Apple silicon or Intel app payload" >&2; exit 1 ;;
esac
HERE=tools/installer
OUT=src-tauri/target/release/bundle/installer
VOLUME="Install YouGlish Downloader"
PKG="$VOLUME.pkg"
SHORTCUT="Open System Settings"

if [ -e "/Volumes/$VOLUME" ]; then
    echo "Eject the disk named \"$VOLUME\" first (Finder sidebar), then run this again." >&2
    exit 1
fi

WORK="$(mktemp -d)"
MOUNT=""
cleanup() {
    [ -n "$MOUNT" ] && hdiutil detach "$MOUNT" -quiet -force 2>/dev/null || true
    rm -rf "$WORK"
}
trap cleanup EXIT

# --- The installer package -------------------------------------------------------------------------------------------
mkdir "$WORK/root"
# ditto keeps the app's signature and attributes intact (cp -R can break the signature).
ditto "$APP" "$WORK/root/YouGlish Downloader.app"
# Not relocatable: otherwise Installer would update a copy of the app it finds somewhere else (a build folder, say)
# instead of the one in /Applications.
pkgbuild --analyze --root "$WORK/root" "$WORK/components.plist" >/dev/null
python3 - "$WORK/components.plist" <<'PY'
import plistlib, sys
p = sys.argv[1]
components = plistlib.load(open(p, "rb"))
for c in components:
    c["BundleIsRelocatable"] = False
    c["BundleOverwriteAction"] = "upgrade"
plistlib.dump(components, open(p, "wb"))
PY
pkgbuild --root "$WORK/root" --component-plist "$WORK/components.plist" --install-location /Applications \
         --identifier local.mike.YouGlishDownloader --version "$VERSION" --ownership recommended \
         --scripts "$HERE/pkg/scripts" "$WORK/YouGlish-Downloader-component.pkg" >/dev/null
mkdir "$WORK/resources"
python3 "$HERE/pkg/make_pages.py" "$WORK/resources" "$MIN_MACOS" "$CPU_LABEL"
sed -e "s/@VERSION@/$VERSION/" -e "s/@HOST_ARCH@/$HOST_ARCH/" -e "s/@MIN_MACOS@/$MIN_MACOS/" "$HERE/pkg/distribution.xml" > "$WORK/distribution.xml"
productbuild --distribution "$WORK/distribution.xml" --resources "$WORK/resources" \
             --package-path "$WORK" "$WORK/YouGlish-Downloader.pkg" >/dev/null

# --- The guided disk image (headless, so CI ships the same installer as local builds) ---
PYTHON=.tools/installer-python/bin/python
if [ ! -x "$PYTHON" ]; then python3 -m venv .tools/installer-python; fi
"$PYTHON" -m pip install --disable-pip-version-check -r "$HERE/requirements.txt"

swiftc -O "$HERE/render_dmg_background.swift" -o "$WORK/render_bg"
swiftc -O "$HERE/render_dmg_icons.swift" -o "$WORK/render_icons"
swiftc -O "$HERE/create_settings_alias.swift" -o "$WORK/create_alias"
ICON_SIZE=112
BOX="$HERE/assets/classic-package.png"
JSON="$HERE/pkg/text/en.json"
TILE="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["d_tile"])' "$JSON")"
mkdir -p "$WORK/stage/.background"
"$WORK/render_bg" "$WORK/bg.png" 1 "$JSON" "$WORK/layout.sh" 0
"$WORK/render_bg" "$WORK/bg@2x.png" 2 "$JSON" "$WORK/layout.sh" 0
tiffutil -cathidpicheck "$WORK/bg.png" "$WORK/bg@2x.png" -out "$WORK/stage/.background/steps.tiff" 2>/dev/null
. "$WORK/layout.sh"
cp "$WORK/YouGlish-Downloader.pkg" "$WORK/stage/$PKG"
"$WORK/create_alias" "$WORK/stage/$SHORTCUT"
"$WORK/render_icons" "$WORK/stage/$SHORTCUT" "$ICON_SIZE" "$TILE"
"$WORK/render_icons" "$WORK/stage/$PKG" --from "$BOX"

mkdir -p "$OUT"
DMG="$OUT/$(node scripts/release-names.mjs darwin "$ARCH" "$VERSION")"
rm -f "$DMG"
"$PYTHON" "$HERE/build_dmg.py" "$DMG" "$VOLUME" "$WORK/stage/$PKG" "$WORK/stage/$SHORTCUT" \
  "$WORK/stage/.background/steps.tiff" "$H" "$PKG_X" "$PKG_Y" "$TILE_X" "$TILE_Y"
hdiutil verify "$DMG" >/dev/null
echo "Ready to share: $(pwd)/$DMG ($(du -h "$DMG" | cut -f1))"
