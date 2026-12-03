"""Transport regression tests without installing tools or using real account data."""
import copy
import runpy
import sys
import types
import unittest
from pathlib import Path
from unittest.mock import patch


class BaseExtractor:
    def __init_subclass__(cls, plugin_name=None, **kwargs):
        super().__init_subclass__(**kwargs)

    def _real_extract(self, url):
        self.calls += 1
        if self.failure:
            raise self.failure
        return self.info


class SubtitleNetworkTests(unittest.TestCase):
    def setUp(self):
        youtube = types.ModuleType("yt_dlp.extractor.youtube")
        youtube.YoutubeIE = BaseExtractor
        module = Path(__file__).resolve().parents[2] / "src-tauri/resources/yt-dlp-plugins/youglish/yt_dlp_plugins/extractor/subtitle_network.py"
        with patch.dict(sys.modules, {"yt_dlp.extractor.youtube": youtube}):
            adapter = runpy.run_path(str(module))["_YouGlishYoutubeIE"]
        self.extractor = adapter()
        self.extractor.calls = 0
        self.extractor.failure = None

    def test_only_subtitle_transport_hint_changes(self):
        track = {"url": "https://example.test/captions", "ext": "json3", "impersonate": True,
                 "http_headers": {"Accept-Language": "en"}}
        info = {"id": "fixture", "duration": 20,
                "formats": [{"url": "https://example.test/media", "impersonate": True}],
                "subtitles": {"en": [copy.deepcopy(track)]},
                "automatic_captions": {"en-orig": [copy.deepcopy(track)]}}
        original = copy.deepcopy(info)
        self.extractor.info = info
        result = self.extractor._real_extract("https://example.test/watch")
        for key in ("subtitles", "automatic_captions"):
            for tracks in original[key].values():
                for item in tracks:
                    item.pop("impersonate")
        self.assertEqual(result, original)
        self.assertEqual(self.extractor.calls, 1)

    def test_videos_without_captions_remain_usable(self):
        self.extractor.info = {"id": "fixture", "subtitles": None}
        self.assertEqual(self.extractor._real_extract("https://example.test/watch"), self.extractor.info)

    def test_upstream_errors_are_not_retried_or_suppressed(self):
        self.extractor.failure = RuntimeError("fixture access denied")
        with self.assertRaisesRegex(RuntimeError, "access denied"):
            self.extractor._real_extract("https://example.test/watch")
        self.assertEqual(self.extractor.calls, 1)


if __name__ == "__main__":
    unittest.main()
