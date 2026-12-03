"""Generate the guided installer's Finder layout without a GUI or Automation permission."""
from pathlib import Path
import sys
import dmgbuild

image, volume, package, shortcut, background, height, pkg_x, pkg_y, tile_x, tile_y = sys.argv[1:]
settings = {
    "format": "UDZO",
    "filesystem": "HFS+",
    "files": [package, shortcut],
    "background": background,
    "window_rect": ((200, 80), (660, int(height) + 28)),
    "icon_size": 112,
    "text_size": 13,
    "show_toolbar": False,
    "show_status_bar": False,
    "show_sidebar": False,
    "default_view": "icon-view",
    "icon_locations": {
        Path(package).name: (int(pkg_x), int(pkg_y)),
        Path(shortcut).name: (int(tile_x), int(tile_y)),
    },
}
dmgbuild.build_dmg(image, volume, settings=settings)
