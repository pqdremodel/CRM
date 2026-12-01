"""Local CRM development server; always serve the current workspace files."""
import http.server
from pathlib import Path


class DevelopmentHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(Path(__file__).resolve().parent), **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()

    def do_GET(self):
        # Old cached HTML may send a conditional request; return the actual file.
        if 'If-Modified-Since' in self.headers:
            del self.headers['If-Modified-Since']
        super().do_GET()


if __name__ == '__main__':
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 8080), DevelopmentHandler)
    print('Serving current CRM files at http://localhost:8080', flush=True)
    server.serve_forever()
