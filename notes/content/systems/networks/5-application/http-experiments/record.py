"""Talks to tiny_server.py over TCP and writes down every byte it answers.

    python3 record.py > recorded.json

Each case is a list of messages sent to a freshly started server, one after
the other. A message goes down the open connection, or a new one if the server
closed the last. The Date line is replaced, because it changes with every run.
As a check that doesn't depend on this server's author, each reply is also
read by Python's http.client.
"""
import http.client
import io
import itertools
import json
import os
import re
import socket
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MENU = "soup 6\nbread 3\ncake 4\n"


def req(line, body=None, host=True, length=True, **fields):
    out = [line + " HTTP/1.1"] + ["Host: cafe.example"] * host
    out += [f"{k.replace('_', '-')}: {v}" for k, v in fields.items()]
    if body is not None and length:
        out.append(f"Content-Length: {len(body.encode())}")
    return "\r\n".join(out) + "\r\n\r\n" + (body or "")


GET, PUT = req("GET /menu"), req("PUT /menu", MENU)
DELETE, POST = req("DELETE /menu"), req("POST /orders", "one soup\n")
KEYED = req("POST /orders", "one soup\n", Idempotency_Key='"k1"')
CASES = {
    "read": [GET, GET],
    "head": [req("HEAD /menu"), GET],
    "options": [req("OPTIONS /menu"), req("OPTIONS /orders"), req("OPTIONS /nothing")],
    "put twice": [PUT, PUT, GET],
    "put creates": [req("PUT /lunch", "pie 9\n"), req("GET /lunch"), req("DELETE /lunch"), req("GET /lunch")],
    "delete twice": [DELETE, DELETE, GET, PUT, GET],
    "post twice": [POST, POST, req("GET /orders"), req("GET /orders/2"), req("GET /orders/3"), req("GET /orders/02")],
    "post with a key": [KEYED, KEYED, req("GET /orders"), req("POST /orders", "two soups\n", Idempotency_Key='"k1"')],
    "wrong method": [req("POST /menu", "x"), req("PUT /orders", "x"), req("DELETE /orders"), req("PATCH /menu", "x"), req("PUT /orders/1", "x")],
    "unknown method": [req("FETCH /menu"), req("get /menu")],
    "pages are limited": [req(f"PUT /p{i}", "x") for i in range(5)] + [req("PUT /p0", "y")],
    "no host": [req("GET /menu", host=False), GET],
    "two hosts": [req("GET /menu", Host="other.example")],
    "a full url": [req("GET http://cafe.example/menu"), req("GET HTTP://cafe.example/orders"), req("GET http://cafe.example"), req("GET /http://cafe.example/menu")],
    "other versions": ["GET /menu HTTP/0.9\r\nHost: a\r\n\r\n", "GET /menu HTTP/1.2\r\nHost: a\r\n\r\n"],
    "1.0 needs no host": ["GET /menu HTTP/1.0\r\n\r\n", GET],
    "2.0 as text": ["GET /menu HTTP/2.0\r\nHost: a\r\n\r\n"],
    "close": [req("GET /menu", Connection="close"), GET],
    "bad lines": ["GET /menu\r\n\r\n", "GET  /menu HTTP/1.1\r\n\r\n", "hello\r\n\r\n", "GET /menu HTTP/1.1\r\nHost : a\r\n\r\n", "GET /menu HTTP/1.1\r\nHost: a\r\nnonsense\r\n\r\n"],
    "still reading": ["GET /menu HTTP/1.1\r\nHost: a\r\n"],
    "body too short": [req("PUT /menu", "soup", length=False, Content_Length=9)],
    "body too long": [req("PUT /menu", "soup 6\nbread 3\n", length=False, Content_Length=7), GET],
    "body without length": [req("PUT /menu", "soup 5\n", length=False), GET],
    "bad length": [req("PUT /menu", "x", length=False, Content_Length="one"), req("PUT /menu", "x", length=False, Content_Length="-1")],
    "large": [req("PUT /menu", "x" * 401)],
    "chunked": [req("PUT /menu", "1\r\nx\r\n0\r\n\r\n", length=False, Transfer_Encoding="chunked")],
    "pipelined": [GET + req("GET /orders") + DELETE + GET],
    "accents": [req("PUT /menu", "crème brûlée 7 €\n"), GET],
    "a post under a condition": [POST, req("POST /orders", "tea\n", If_Match='"o0"'), req("POST /orders", "tea\n", If_Match='"o1"')],
    "missing before condition": [DELETE, req("DELETE /menu", If_Match='"v1"'), req("GET /menu", If_None_Match="*"), req("PUT /menu", MENU, If_Match='"v1"'), req("PUT /menu", MENU, If_None_Match="*"), req("PUT /menu", MENU, If_None_Match="*")],
    "options ignores conditions": [req("OPTIONS /menu", If_Match='"v9"')],
    "a guarded put, and its retry": [req("PUT /menu", MENU, If_Match='"v1"')] * 2 + [GET],
}
# Every method against every pair of conditions, with the page at "v2".
VALUES = [None, "*", '"v2"', '"v1"', 'W/"v2"', '"v1", "v2"', "v2", '""']
for method, m, n in itertools.product(["GET", "HEAD", "PUT", "DELETE"], VALUES, VALUES):
    fields = {k: v for k, v in (("If_Match", m), ("If_None_Match", n)) if v is not None}
    CASES[f"{method} {m} {n}"] = [PUT, req(f"{method} /menu", "tea 2\n" if method == "PUT" else None, **fields)]


class Fake:
    def __init__(self, data):
        self.data = data

    def makefile(self, *_):
        return io.BytesIO(self.data)


def read_replies(sock, sent):
    """Everything the server says to one message; it is quiet once it waits for more."""
    sock.sendall(sent.encode())
    sock.settimeout(0.05)
    got, closed = b"", False
    try:
        while True:
            more = sock.recv(65536)
            if not more:
                closed = True
                break
            got += more
    except socket.timeout:
        pass
    return got, closed


def run(messages):
    server = subprocess.Popen([sys.executable, os.path.join(HERE, "tiny_server.py"), "0"], stdout=subprocess.PIPE, text=True)
    port = int(server.stdout.readline())
    sock, said = None, []
    try:
        for m in messages:
            sock = sock or socket.create_connection(("127.0.0.1", port))
            got, closed = read_replies(sock, m)
            if got and m.count("HTTP/1.1") == 1:
                r = http.client.HTTPResponse(Fake(got), method=m.split(" ")[0])
                r.begin()
                body = r.read()
                assert got.endswith(body) and r.status == int(got.split(b" ")[1])
            said.append({"text": re.sub(r"Date: [^\r]*", "Date: *", got.decode()), "closed": closed})
            if closed:
                sock.close()
                sock = None
    finally:
        server.kill()
        server.wait()
    return said


if __name__ == "__main__":
    out = [{"name": k, "sent": v, "said": run(v)} for k, v in CASES.items()]
    json.dump(out, sys.stdout, indent=0, ensure_ascii=False)
