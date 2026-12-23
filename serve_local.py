"""Launch Robot Arm Lab on this PC."""

import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".wasm": "application/wasm",
        ".task": "application/octet-stream",
        ".webmanifest": "application/manifest+json",
    }

    def __init__(self, *args):
        super().__init__(*args, directory=str(Path(__file__).resolve().parent))


def main():
    try:
        server = ThreadingHTTPServer(("127.0.0.1", 8787), Handler)
    except OSError:
        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    with server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"Robot Arm Lab   {url}", flush=True)
        print("사용 중에는 이 창을 열어 두세요. 창을 닫으면 서버가 종료됩니다.")
        webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
