"""Serve the desk on loopback, or build a self-contained offline viewer."""
import argparse
import base64
import json
import threading
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from patram import Reader, parse
from samples_io import ensure_samples

ROOT = Path(__file__).resolve().parent


def build(mode=None):
    ensure_samples()
    demo = ROOT/"samples"/"demo"
    records = json.loads((demo/"labels.json").read_text())
    for s in records:
        b64 = base64.b64encode((demo/(s["id"]+".jpg")).read_bytes()).decode()
        s["image"] = "data:image/jpeg;base64," + b64
    sample = dict(slips=records, register=(demo/"register.csv").read_text())
    def web(name):
        return (ROOT/name).read_text(encoding="utf-8")
    return (web("desk.html").replace("/*STYLES*/", web("style.css"))
            .replace("/*DATA*/", json.dumps(sample)).replace("/*CORE*/", web("checks.js"))
            .replace("/*APP*/", web("ui.js")).replace("/*LIVE*/null", json.dumps(mode)))


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, obj):
        html = isinstance(obj, str)
        data = (obj if html else json.dumps(obj)).encode()
        self.send_response(status)
        self.send_header("Content-Type", ("text/html" if html else "application/json")+"; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy",
                         "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
                         "img-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path != "/":
            return self.reply(404, {"error": "Not found"})
        self.reply(200, self.server.page)

    def do_POST(self):
        if self.path != "/read" or not self.server.reader:
            return self.reply(404, {"error": "Start with --mode nf4 for live inference."})
        if self.headers.get("X-Desk") != "local" or self.headers.get("Host") not in {
                f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}"}:
            return self.reply(403, {"error": "Local desk only"})
        size = self.headers.get("Content-Length", "")
        if not size.isdigit() or not 1 <= int(size) <= 8_000_000:
            return self.reply(413, {"error": "Upload one image up to 8 MB."})
        data = self.rfile.read(int(size))
        try:
            with self.server.lock:
                raw = self.server.reader.read(data)
            self.reply(200, {"fields": parse(raw)})
        except (ValueError, OSError):
            self.reply(400, {"error": "Please use a valid JPEG, PNG or WebP up to 18 megapixels."})
        except Exception as exc:
            print("Inference failed:", type(exc).__name__)
            self.reply(500, {"error": "Patram could not process this page. Check the GPU runtime."})


def serve(port, mode, revision):
    reader = Reader(mode, revision) if mode else None
    with ThreadingHTTPServer(("127.0.0.1", port), Handler) as http:
        http.reader, http.lock, http.page = reader, threading.Lock(), build(mode)
        print(f"DoodhHisab at http://127.0.0.1:{port}  |  {mode or 'offline review'}", flush=True)
        http.serve_forever()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--port", type=int, default=8765)
    p.add_argument("--mode", choices=["int8", "nf4", "bf16"])
    p.add_argument("--revision")
    p.add_argument("--export", type=Path, help="Create a portable offline HTML desk")
    a = p.parse_args()
    if a.export:
        a.export.write_text(build(), encoding="utf-8")
    else:
        serve(a.port, a.mode, a.revision)
