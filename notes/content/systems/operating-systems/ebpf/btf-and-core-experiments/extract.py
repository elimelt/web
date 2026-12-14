"""Pull the raw BTF blob out of a compressed x86 bzImage (vmlinuz).

Usage: python3 extract.py vmlinuz-6.8.0-155-generic btf68.bin

The bzImage payload is a zstd frame; the script finds the first zstd frame
magic, decompresses from there with the zstd command-line tool (trailing
bytes after the frame are ignored), then scans the decompressed vmlinux for
BTF headers (magic 0xeb9f, version 1, flags 0, hdr_len 24) and writes the
largest blob found, hdr_len + str_off + str_len bytes.
"""
import struct, subprocess, sys

src, dst = sys.argv[1], sys.argv[2]
img = open(src, "rb").read()
zoff = img.find(b"\x28\xb5\x2f\xfd")
assert zoff >= 0, "no zstd frame in image"
print(f"zstd frame at offset {zoff}")
raw = subprocess.run(["zstd", "-dc", "--no-progress"], input=img[zoff:], capture_output=True).stdout
print(f"decompressed {len(raw)} bytes")
hdr = b"\x9f\xeb\x01\x00\x18\x00\x00\x00"
# Small BTF blobs can appear earlier in the image; the kernel's own .BTF
# section is the largest well-formed one.
best = None
off = raw.find(hdr)
while off >= 0:
    _, _, _, hdr_len, toff, tlen, soff, slen = struct.unpack_from("<HBBIIIII", raw, off)
    size = hdr_len + max(toff + tlen, soff + slen)
    if off + size <= len(raw) and (best is None or size > best[1]):
        best = (off, size, tlen, slen)
    off = raw.find(hdr, off + 1)
assert best, "no BTF header found"
off, size, tlen, slen = best
open(dst, "wb").write(raw[off:off + size])
print(f"BTF at offset {off}: {size} bytes (types {tlen}, strings {slen})")
