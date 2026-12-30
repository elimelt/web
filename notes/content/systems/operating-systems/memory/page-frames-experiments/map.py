"""python3 map.py GUEST_OUTPUT MAP.gz: keeps the free-frame map and the matching buddyinfo line of one run."""
import base64
import gzip
import re
import sys

text = open(sys.argv[1]).read()
line = re.search(r"at the dump\n(.*)", text).group(1).strip()
packed = re.search(r"\nHEX\n(.*?)\nENDHEX", text, re.S).group(1)
frames = gzip.decompress(base64.b64decode("".join(packed.split()))).decode().strip()
with gzip.GzipFile(sys.argv[2], "wb", mtime=0) as out:
    out.write(f"{line}\n{frames}\n".encode())
