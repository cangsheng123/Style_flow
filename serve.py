from http.server import SimpleHTTPRequestHandler
from socketserver import TCPServer

PORT = 8787


class ReusableTCPServer(TCPServer):
    allow_reuse_address = True


if __name__ == "__main__":
    with ReusableTCPServer(("0.0.0.0", PORT), SimpleHTTPRequestHandler) as httpd:
        print(f"StyleFlow Lite running at http://127.0.0.1:{PORT}")
        httpd.serve_forever()
