"""Installer metadata and upgrade safety, without installing or touching app profiles."""
from pathlib import Path
import platform
import subprocess
import tempfile
import time
import unittest

ROOT = Path(__file__).resolve().parents[2]


class InstallerPagesTests(unittest.TestCase):
    def test_pages_match_both_payload_architectures_and_minimum_os(self):
        for architecture in ["Apple silicon", "Intel"]:
            with tempfile.TemporaryDirectory() as output:
                subprocess.run(["python3", str(ROOT / "tools/installer/pkg/make_pages.py"), output, "13.0", architecture], check=True)
                page = (Path(output) / "en.lproj/welcome.html").read_text()
                self.assertIn(f"macOS 13.0 or newer on a Mac with {architecture}", page)
                self.assertNotIn("@MIN_MACOS@", page)
                self.assertNotIn("@CPU_LABEL@", page)


@unittest.skipUnless(platform.system() == "Darwin", "macOS package script")
class InstallerUpgradeTests(unittest.TestCase):
    def test_running_app_blocks_install_without_being_terminated(self):
        # argv[0] models only our disposable sleep process; no real app is launched or stopped.
        child = subprocess.Popen(["/Applications/YouGlish Downloader.app/Contents/MacOS/video-downloader", "30"], executable="/bin/sleep")
        try:
            time.sleep(0.1)
            result = subprocess.run(["/bin/sh", str(ROOT / "tools/installer/pkg/scripts/preinstall")], capture_output=True, text=True)
            self.assertEqual(result.returncode, 1)
            self.assertIn("Quit it before installing", result.stderr)
            self.assertIsNone(child.poll())
        finally:
            child.terminate()
            child.wait()


if __name__ == "__main__":
    unittest.main()
