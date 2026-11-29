import os
import sys
import urllib.parse

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from server import IntelliRouteHandler

class handler(IntelliRouteHandler):
    def _restore_vercel_path(self):
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query)
        if "__vpath" in qs:
            real_path = qs.pop("__vpath")[0]
            remaining_qs = urllib.parse.urlencode(qs, doseq=True)
            self.path = f"{real_path}?{remaining_qs}" if remaining_qs else real_path

    def do_GET(self):
        self._restore_vercel_path()
        return super().do_GET()

    def do_POST(self):
        self._restore_vercel_path()
        return super().do_POST()
