"""Time to the first byte, straight to an origin and through edge.py.

Real TCP and TLS 1.3 between network namespaces. The wire between two of them
is linkem.c from the HTTP note, which holds every packet for half the round
trip that places.json gives, plus 10 ms per trip for the viewer's own line.
Needs root, a C compiler and openssl:

    python3 measure.py         # writes measured.json, about two minutes
"""

import json
import os
import platform
import socket
import ssl
import statistics
import subprocess
import sys
import tempfile
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from edge import Edge, Reply, Request  # noqa: E402

LINKEM = os.path.join(HERE, "..", "http-experiments", "linkem.c")
LINE, RUNS = 10, 5  # ms per trip on the viewer's line
SCENES = [("Sydney", "London", "Sydney"), ("Sydney", "London", "Singapore"), ("Sydney", "Johannesburg", "Singapore")]
PAGE = "x" * 1000


def rtt(a, b):
    data = json.load(open(os.path.join(HERE, "places.json")))
    names = [p["name"] for p in data["places"]]
    return data["rtt"][names.index(a)][names.index(b)]


# HTTP, just enough of it

def read_message(f):
    first = f.readline().decode().strip()
    if not first:
        return None, None, None
    headers = {}
    while line := f.readline().decode().strip():
        name, _, value = line.partition(":")
        headers[name.lower()] = value.strip()
    return first, headers, f.read(int(headers.get("content-length", 0))).decode()


def write_message(s, first, headers, body=""):
    lines = [first] + [f"{k}: {v}" for k, v in headers.items() if k != "content-length"]
    s.sendall(("\r\n".join(lines) + f"\r\ncontent-length: {len(body)}\r\n\r\n{body}").encode())


def connect(ip):
    s = socket.create_connection((ip, 443))
    s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    context = ssl.create_default_context()
    context.check_hostname, context.verify_mode = False, ssl.CERT_NONE
    context.minimum_version = ssl.TLSVersion.TLSv1_3
    return context.wrap_socket(s)


def serve(ip, cert, answer):
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(cert, cert)
    context.minimum_version = ssl.TLSVersion.TLSv1_3
    listener = socket.create_server((ip, 443), backlog=64)
    print("ready", flush=True)

    def talk(raw):
        raw.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        with context.wrap_socket(raw, server_side=True) as s, s.makefile("rb") as f:
            while (message := read_message(f))[0]:
                first, headers, _ = message
                reply = answer(Request(headers["host"], first.split()[1], headers))
                write_message(s, "HTTP/1.1 200 OK", reply.headers, reply.body)

    while True:
        raw, _ = listener.accept()
        threading.Thread(target=talk, args=(raw,), daemon=True).start()


def run_origin(ip, cert):
    serve(ip, cert, lambda request: Reply({"cache-control": "s-maxage=86400"}, PAGE))


def run_edge(ip, cert, origin):
    """Keeps one connection to the origin, except for paths that start with /cold."""
    kept, lock = [], threading.Lock()

    def ask(request):
        with lock:
            if request.path.startswith("/cold"):
                s = connect(origin)
                f = s.makefile("rb")
            else:
                if not kept:
                    s = connect(origin)
                    kept.append((s, s.makefile("rb")))
                s, f = kept[0]
            write_message(s, f"GET {request.path} HTTP/1.1", {"host": request.host})
            _, headers, body = read_message(f)
            return Reply(headers, body)

    serve(ip, cert, Edge(ask, time.monotonic).get)


def first_byte(ip, path, warm):
    """Milliseconds from connect(), or from the request on a connection that is open and used."""
    if warm:
        s = connect(ip)
        write_message(s, "GET /warm HTTP/1.1", {"host": "shop.example"})
        read_message(s.makefile("rb"))
    start = time.perf_counter()
    if not warm:
        s = connect(ip)
    write_message(s, f"GET {path} HTTP/1.1", {"host": "shop.example"})
    s.recv(1)
    return (time.perf_counter() - start) * 1e3


def run_viewer(ip, kind):
    out = {}
    if kind == "edge":  # so that the edge's connection to the origin is open
        first_byte(ip, "/warm", False)
    names = ["cold", "miss", "hit"] if kind == "edge" else ["direct"]
    for run in range(RUNS):
        for name in names:
            for warm in (False, True):
                path = f"/{'cold' if name == 'cold' else 'page'}-{run}-{warm}"
                out.setdefault(f"{name} {'open' if warm else 'new'}", []).append(round(first_byte(ip, path, warm), 1))
    print(json.dumps(out))


# The network

def sh(*command):
    subprocess.run(command, check=True)


def inside(ns, *args):
    return subprocess.Popen(["ip", "netns", "exec", ns, sys.executable, os.path.abspath(__file__), *args],
                            stdout=subprocess.PIPE, text=True)


def link(linkem, a, b, ms, net):
    p = subprocess.Popen([linkem, "--ns-a", a, "--ns-b", b, "--delay-ms", str(ms / 2), "--rate-mbit", "100"],
                         stderr=subprocess.DEVNULL)
    time.sleep(0.3)
    for ns, dev, host in ((a, "tun0", 1), (b, "tun1", 2)):
        sh("ip", "-n", ns, "addr", "add", f"10.41.{net}.{host}/24", "dev", dev)
        sh("ip", "-n", ns, "link", "set", dev, "up", "mtu", "1500")
    return p


def scene(linkem, cert, viewer, origin, edge):
    spaces = ["cdns_v", "cdns_e", "cdns_o", "cdns_dv", "cdns_do"]
    procs = []
    try:
        for ns in spaces:
            sh("ip", "netns", "add", ns)
        near, far, straight = LINE + rtt(viewer, edge), rtt(edge, origin), LINE + rtt(viewer, origin)
        procs += [link(linkem, "cdns_v", "cdns_e", near, 1), link(linkem, "cdns_e", "cdns_o", far, 2),
                  link(linkem, "cdns_dv", "cdns_do", straight, 3)]
        for p in (inside("cdns_o", "origin", "10.41.2.2", cert), inside("cdns_do", "origin", "10.41.3.2", cert),
                  inside("cdns_e", "edge", "10.41.1.2", cert, "10.41.2.2")):
            procs.append(p)
            assert p.stdout.readline().strip() == "ready"
        runs = {}
        for ns, ip, kind in (("cdns_dv", "10.41.3.2", "direct"), ("cdns_v", "10.41.1.2", "edge")):
            runs |= json.loads(inside(ns, "viewer", ip, kind).communicate()[0])
        counted = {"direct new": 3 * straight, "direct open": straight, "miss new": 3 * near + far,
                   "miss open": near + far, "hit new": 3 * near, "hit open": near,
                   "cold new": 3 * near + 3 * far, "cold open": near + 3 * far}
        rows = {k: {"counted": counted[k], "median": statistics.median(v), "runs": v} for k, v in runs.items()}
        for k, r in rows.items():
            print(f"{viewer} {origin} {edge} {k}: {r['counted']} {r['median']}", file=sys.stderr, flush=True)
        return {"viewer": viewer, "origin": origin, "edge": edge, "times": rows}
    finally:
        for p in procs:
            p.terminate()
        for ns in spaces:
            subprocess.run(["ip", "netns", "del", ns])


def main():
    with tempfile.TemporaryDirectory() as tmp:
        linkem, cert = os.path.join(tmp, "linkem"), os.path.join(tmp, "cert.pem")
        sh("cc", "-O2", "-o", linkem, LINKEM)
        subprocess.run(["openssl", "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes",
                        "-days", "2", "-subj", "/CN=shop.example", "-keyout", cert, "-out", cert + ".crt"],
                       check=True, capture_output=True)
        with open(cert, "a") as f:
            f.write(open(cert + ".crt").read())
        result = {"kernel": platform.release(), "python": platform.python_version(), "openssl": ssl.OPENSSL_VERSION,
                  "scenes": [scene(linkem, cert, *s) for s in SCENES]}
    json.dump(result, open(os.path.join(HERE, "measured.json"), "w"), indent=1)


if __name__ == "__main__":
    roles = {"origin": run_origin, "edge": run_edge, "viewer": run_viewer}
    roles[sys.argv[1]](*sys.argv[2:]) if len(sys.argv) > 1 else main()
