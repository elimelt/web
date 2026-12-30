"""Packs the first 500,000 references of three recorded programs into refs.bin.gz,
a byte per reference, one program after another. The recordings are those of
systems/operating-systems/memory/page-fault-experiments (capture.sh makes them).

    python3 pack_refs.py ../../../operating-systems/memory/page-fault-experiments/traces
"""
import gzip
import pathlib
import struct
import sys

N = 500_000
out = b""
for name in ("sort200k", "gzip9", "bzip2"):
    raw = gzip.decompress((pathlib.Path(sys.argv[1]) / f"{name}.u16.gz").read_bytes())
    refs = struct.unpack(f"<{N}H", raw[: 2 * N])
    out += bytes(refs)  # fails if a page number needs more than a byte
    print(f"{name}: {len(set(refs))} pages")
pathlib.Path(__file__).with_name("refs.bin.gz").write_bytes(gzip.compress(out, 9, mtime=0))
