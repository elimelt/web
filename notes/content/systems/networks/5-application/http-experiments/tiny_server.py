"""A web server small enough to read: a menu, a list of orders, HTTP/1.1.

    python3 tiny_server.py 8080
    printf 'GET /menu HTTP/1.1\\r\\nHost: cafe.example\\r\\n\\r\\n' | nc localhost 8080

It keeps two kinds of resource. A page (like /menu) can be read, replaced and
deleted. /orders can be read and added to. Everything it says about the
protocol follows RFC 9110 and RFC 9112; the section numbers are beside the
code. record.py talks to it over TCP and stores what it answers, and the
figure on the page is tested against those answers.
"""
import re
import socket
import sys
import threading
from email.utils import formatdate

# [precondition]
def tags(value):
    """'"v1", W/"v2"' as a list. No tag here holds a comma."""
    return [t.strip() for t in value.split(",")]

def refuse(method, headers, tag):
    """The status to refuse with, or None to go ahead.

    tag is the page's present tag, None if there is no page."""
    if "if-match" in headers:
        want = tags(headers["if-match"])
        if tag is None or (want != ["*"] and tag not in want):
            return 412
    if "if-none-match" in headers:
        have = [t.removeprefix("W/")
                for t in tags(headers["if-none-match"])]
        if tag is not None and (have == ["*"] or tag in have):
            return 304 if method in ("GET", "HEAD") else 412
    return None
# [/precondition]

REASON = {
    200: "OK", 201: "Created", 204: "No Content", 304: "Not Modified",
    400: "Bad Request", 404: "Not Found", 405: "Method Not Allowed",
    411: "Length Required", 412: "Precondition Failed", 413: "Content Too Large",
    422: "Unprocessable Content", 501: "Not Implemented", 505: "HTTP Version Not Supported",
    507: "Insufficient Storage",
}
KNOWN = ("GET", "HEAD", "POST", "PUT", "DELETE", "OPTIONS", "PATCH", "QUERY", "TRACE", "CONNECT")
MAX_BODY, MAX_PAGES = 400, 4


class Cafe:
    """What the server holds, and what each method does to it."""

    def __init__(self):
        self.version = 0
        self.pages = {}
        self.orders = []
        self.orders_tag = self.new_tag("o")
        self.keys = {}
        self.put("/menu", "soup 6\nbread 3\n")

    def new_tag(self, letter="v"):
        if letter == "o":
            return f'"o{len(self.orders)}"'
        self.version += 1
        return f'"v{self.version}"'

    def put(self, path, text):
        """The same text again changes nothing, not even the tag."""
        old = self.pages.get(path)
        if old is None or old[0] != text:
            self.pages[path] = (text, self.new_tag())

    def find(self, path):
        """(text, tag, methods) of a resource; text is None if it doesn't exist."""
        if path == "/orders":
            return "".join(f"{i + 1}. {o}\n" for i, o in enumerate(self.orders)), self.orders_tag, "GET, HEAD, POST, OPTIONS"
        if path.startswith("/orders/"):
            n = path[8:]
            ok = n.isascii() and n.isdigit() and str(int(n)) == n and 1 <= int(n) <= len(self.orders)
            return (self.orders[int(n) - 1] + "\n", f'"i{n}"', "GET, HEAD, OPTIONS") if ok else (None, None, "")
        text, tag = self.pages.get(path, (None, None))
        return text, tag, "GET, HEAD, PUT, DELETE, OPTIONS"

    def handle(self, method, path, headers, body):
        """(status, fields, content) for one well-formed request."""
        if method not in KNOWN:
            return 501, [], ""
        text, tag, methods = self.find(path)
        if text is None and not (method == "PUT" and methods):
            return 404, [], ""
        if method not in methods.split(", "):
            return 405, [("Allow", methods)], ""
        if method == "OPTIONS":
            return 204, [("Allow", methods)], ""
        if method == "PUT" and text is None and len(self.pages) >= MAX_PAGES:
            return 507, [], ""
        no = refuse(method, headers, tag)
        if no:
            return no, [("ETag", tag)] if no == 304 else [], ""
        if method in ("GET", "HEAD"):
            return 200, [("Content-Type", "text/plain"), ("ETag", tag)], text
        if method == "PUT":
            self.put(path, body)
            return (201 if text is None else 204), [("ETag", self.pages[path][1])], ""
        if method == "DELETE":
            del self.pages[path]
            return 204, [], ""
        key = headers.get("idempotency-key")
        if key in self.keys:
            said, answer = self.keys[key]
            return answer if said == body else (422, [], "")
        self.orders.append(" ".join(body.split()))
        self.orders_tag = self.new_tag("o")
        answer = (201, [("Location", f"/orders/{len(self.orders)}")], "")
        if key is not None:
            self.keys[key] = (body, answer)
        return answer


def parse(data):
    """One request from the front of data: (request, rest), None if more bytes
    are needed, or a status if it can't be a request."""
    while data.startswith(b"\r\n"):  # RFC 9112 2.2
        data = data[2:]
    head, end, rest = data.partition(b"\r\n\r\n")
    if not end:
        return None
    line, *fields = head.decode("latin-1").split("\r\n")
    parts = line.split(" ")
    if len(parts) != 3 or not all(parts) or not parts[2].startswith("HTTP/"):
        return 400
    if parts[2] not in ("HTTP/1.1", "HTTP/1.0"):
        return 505
    headers = {}
    for f in fields:
        name, colon, value = f.partition(":")
        if not colon or not name or name != name.strip() or " " in name:  # 9112 5.1
            return 400
        name, value = name.lower(), value.strip()
        if name in headers and name in ("host", "content-length"):  # 9112 3.2, 6.3
            return 400
        headers[name] = f"{headers[name]}, {value}" if name in headers else value
    if parts[2] == "HTTP/1.1" and "host" not in headers:  # 9112 3.2
        return 400
    if "transfer-encoding" in headers:  # 9112 6.3 lets a server insist on a length
        return 411
    length = headers.get("content-length", "0")
    if not (length.isascii() and length.isdigit()):
        return 400
    if int(length) > MAX_BODY:
        return 413
    if len(rest) < int(length):
        return None
    body = rest[:int(length)].decode("utf-8", "replace").replace("\r\n", "\n")
    last = parts[2] == "HTTP/1.0" or "close" in headers.get("connection", "").lower()  # 9112 9.3
    path = re.sub(r"^https?://[^/?]+", "", parts[1], flags=re.I) or "/"  # 9112 3.2.2: a full URL is fine too
    return (parts[0], path, headers, body, last), rest[int(length):]


def message(status, fields, content, method="GET", date=None):
    """The response as bytes. 204 and 304 have no content and no length."""
    out = [f"HTTP/1.1 {status} {REASON[status]}", f"Date: {date or formatdate(usegmt=True)}"]
    out += [f"{n}: {v}" for n, v in fields]
    content = content.encode()
    if status not in (204, 304):
        out.append(f"Content-Length: {len(content)}")
    if method == "HEAD":
        content = b""
    return "\r\n".join(out).encode() + b"\r\n\r\n" + content


def serve(conn, cafe, lock):
    data = b""
    with conn:
        while True:
            got = parse(data)
            if got is None:
                more = conn.recv(65536)
                if not more:
                    return
                data += more
            elif isinstance(got, int):
                conn.sendall(message(got, [("Connection", "close")], ""))
                return
            else:
                (method, path, headers, body, last), data = got
                with lock:
                    status, fields, content = cafe.handle(method, path, headers, body)
                conn.sendall(message(status, fields + [("Connection", "close")] * last, content, method))
                if last:
                    return


def main(port):
    cafe, lock = Cafe(), threading.Lock()
    with socket.create_server(("127.0.0.1", port)) as s:
        print(s.getsockname()[1], flush=True)
        while True:
            conn, _ = s.accept()
            threading.Thread(target=serve, args=(conn, cafe, lock), daemon=True).start()


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 8080)
