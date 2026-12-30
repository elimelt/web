"""python3 test_demux.py: the printed receiver against the recorded frames."""
import contextlib, io, json, pathlib, demux

rec = json.loads(pathlib.Path(__file__).with_name("frames.json").read_text())
PATHS = {
    "dns": "ethernet ipv4 udp dns_server",
    "web": "ethernet ipv4 tcp web_server",
    "ping": "ethernet ipv4 icmp",
    "tunnel": "ethernet ipv4 udp vxlan ethernet ipv4 udp dns_server",
    "arp": "ethernet arp",
}


def path(b):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        demux.receive(b)
    return out.getvalue().strip()


for name, want in PATHS.items():
    f = bytes.fromhex(rec["frames"][name])
    assert path(f) == want, name
    if name != "arp":  # a real cable pads short frames; IP's own length cuts that off again
        assert path(f + bytes(18)) == want
        last = getattr(demux, want.split()[-1])
        assert last.got == f[-len(last.got):]
QUESTION = b"\x07example\x03com\0\0\1\0\1"
for name in ("dns", "tunnel"):
    path(bytes.fromhex(rec["frames"][name]))
    assert demux.dns_server.got.endswith(QUESTION) and len(demux.dns_server.got) == 29
path(bytes.fromhex(rec["frames"]["web"]))
assert demux.web_server.got.startswith(b"GET / HTTP/1.1\r\n")
print("ok")
