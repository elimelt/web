"""The payloads the overhead and throughput measurements frame.

Files from this machine (Ubuntu 24.04 packages), cut into 1500-byte frames,
the default PPP and Ethernet MTU, in four classes, and the IP packets of four
real captures from Wireshark's test suite, one frame per packet. The captures
are downloaded into ./data/ (not committed) and checked by SHA-256.
"""

from __future__ import annotations

import hashlib
import struct
import urllib.request
from pathlib import Path

MTU = 1500

FILES = {
    "text": [
        "/usr/lib/python3.12/argparse.py",
        "/usr/lib/python3.12/typing.py",
        "/usr/lib/python3.12/inspect.py",
        "/usr/share/common-licenses/GPL-3",
        "/usr/include/stdio.h",
    ],
    "executable": [
        "/usr/bin/python3.12",
        "/usr/bin/git",
        "/usr/bin/gcc-13",
        "/usr/lib/x86_64-linux-gnu/libc.so.6",
        "/usr/lib/x86_64-linux-gnu/libstdc++.so.6",
    ],
    "compressed": [
        "/usr/share/python-wheels/pip-24.0-py3-none-any.whl",
        "/usr/share/python-wheels/setuptools-68.1.2-py3-none-any.whl",
        "/usr/share/doc/gcc-13-base/changelog.gz",
        "/usr/share/doc/libglib2.0-0t64/changelog.Debian.gz",
        "/usr/share/info/gnupg-module-overview.png",
    ],
}

COMMIT = "6815438ec3f069454764c9806228cf5705ecb849"
NAMES = [
    "rsasnakeoil2.pcap",
    "http2-data-reassembly.pcap",
    "http2_follow_multistream.pcapng",
    "quic-with-secrets.pcapng",
]
SHA256 = [
    "f3f74008e2585d35479b7a234010a584803c240d82723f1f857bac0eb8a8db57",
    "beaad9c9505c4381bcf2e03d614c2e761a8a499c952be47be6e24346e479afe2",
    "e0a782d9abdf01c20fcf6040a4093d48eb9001207edea422cb1e314ad2796a9d",
    "b7c9de1238aef44d53dbe1add125a7b9e344e9063b98850c78dec23632b83942",
]
CAPTURES = dict(zip(NAMES, SHA256))
DATA = Path(__file__).parent / "data"
LINK_HEADER = {1: 14, 113: 16, 276: 20}  # Ethernet, Linux SLL, Linux SLL2


def fetch(name: str) -> bytes:
    DATA.mkdir(exist_ok=True)
    path = DATA / name
    if not path.exists():
        url = f"https://raw.githubusercontent.com/wireshark/wireshark/{COMMIT}/test/captures/{name}"
        path.write_bytes(urllib.request.urlopen(url).read())
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != CAPTURES[name]:
        raise SystemExit(f"{name}: SHA-256 mismatch")
    return raw


def _records(raw: bytes):
    """(linktype, frame) for every packet of a little-endian pcap or pcapng file."""
    magic = struct.unpack_from("<I", raw)[0]
    if magic == 0xA1B2C3D4:
        link = struct.unpack_from("<I", raw, 20)[0]
        off = 24
        while off + 16 <= len(raw):
            incl = struct.unpack_from("<I", raw, off + 8)[0]
            yield link, raw[off + 16 : off + 16 + incl]
            off += 16 + incl
        return
    links, off = [], 0
    while off < len(raw):
        btype, blen = struct.unpack_from("<II", raw, off)
        if btype == 0x0A0D0D0A:
            links = []
        elif btype == 1:
            links.append(struct.unpack_from("<H", raw, off + 8)[0])
        elif btype == 6:
            iface, _, _, cap = struct.unpack_from("<IIII", raw, off + 8)
            yield links[iface], raw[off + 28 : off + 28 + cap]
        off += blen


def ip_packets(name: str) -> list[bytes]:
    """IP packets of a capture: link header stripped, at most one MTU long.

    Larger records were captured before TCP segmentation offload split them
    and never crossed a link at that size, so they are left out.
    """
    out = []
    for link, frame in _records(fetch(name)):
        pkt = frame[LINK_HEADER[link] :]
        if 20 <= len(pkt) <= MTU:
            out.append(pkt)
    return out


def file_frames(path: str) -> list[bytes]:
    raw = Path(path).read_bytes()
    return [raw[i : i + MTU] for i in range(0, len(raw), MTU)]


def corpus() -> dict[str, dict[str, list[bytes]]]:
    """{class: {source name: [frame, ...]}}"""
    out = {cls: {Path(p).name: file_frames(p) for p in paths} for cls, paths in FILES.items()}
    out["packets"] = {name: ip_packets(name) for name in CAPTURES}
    return out


def describe() -> list[dict]:
    rows = []
    for cls, paths in FILES.items():
        for p in paths:
            raw = Path(p).read_bytes()
            rows.append({"class": cls, "source": p, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()})
    for name, sha in CAPTURES.items():
        pk = ip_packets(name)
        rows.append({"class": "packets", "source": f"wireshark@{COMMIT[:8]}:test/captures/{name}",
                     "bytes": sum(map(len, pk)), "packets": len(pk), "sha256": sha})
    return rows


if __name__ == "__main__":
    for r in describe():
        print(r)
