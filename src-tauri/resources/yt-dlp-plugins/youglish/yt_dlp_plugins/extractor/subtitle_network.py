"""Use the app's preferred standard HTTP handler for macOS YouTube subtitles.

The pinned extractor marks subtitle formats for curl_cffi, overriding the app's
prefer-legacy-http-handler option. That curl build can fail DNS lookups on macOS
even while metadata requests through the system resolver work. Removing this
transport hint lets the existing urllib preference apply to subtitle requests.
Cookies, proxy settings, certificate checks, URLs and media formats are preserved.
"""
from yt_dlp.extractor.youtube import YoutubeIE as _YoutubeIE


class _YouGlishYoutubeIE(_YoutubeIE, plugin_name="youglish_macos_subtitle_network"):
    def _real_extract(self, url):
        info = super()._real_extract(url)
        for key in ("subtitles", "automatic_captions"):
            for formats in (info.get(key) or {}).values():
                for track in formats:
                    track.pop("impersonate", None)
        return info
