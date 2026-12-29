"""What a browser-like request costs in QPACK (RFC 9204), with and without waiting.

Seven requests go out in one burst, before anything is acknowledged, and one more
after the server has acknowledged the table entries. The headers are made up. Uses
pylsqpack, the binding of LiteSpeed's ls-qpack that aioquic depends on:

    pip install aioquic==1.10.0 && python3 qpack_cost.py
"""

import pylsqpack


def request(i):
    return [
        (b":method", b"GET"), (b":scheme", b"https"), (b":authority", b"www.example.com"), (b":path", b"/static/img/%d.webp" % i),
        (b"user-agent", b"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36"),
        (b"accept", b"image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8"),
        (b"accept-encoding", b"gzip, deflate, br, zstd"), (b"accept-language", b"en-US,en;q=0.9"),
        (b"referer", b"https://www.example.com/"), (b"cookie", b"session=9f2c4e7ab1d85036c4be27f19a60d3e8; theme=dark; consent=yes"),
    ]


print("as HTTP/1.1 text:", sum(len(k) + len(v) + 4 for k, v in request(1)), "bytes")
for name, table, blocked in (("defaults, no table", 0, 0), ("table, never wait", 4096, 0), ("table, may wait", 4096, 100)):
    enc, dec = pylsqpack.Encoder(), pylsqpack.Decoder(table, blocked)
    if table:
        dec.feed_encoder(enc.apply_settings(table, blocked))
    sizes, inserts = [], 0
    for i in range(8):
        if i == 7 and table:
            # Insert Count Increment (RFC 9204 §4.4.3), one entry at a time until the encoder knows of all.
            while True:
                try:
                    enc.feed_decoder(b"\x01")
                    inserts += 1
                except pylsqpack.DecoderStreamError:
                    break
        table_bytes, header_bytes = enc.encode(4 * i, request(i))
        sizes.append((len(header_bytes), len(table_bytes)))
        dec.feed_encoder(table_bytes)
        assert dec.feed_header(4 * i, header_bytes)[1] == request(i)
    print(f"{name}: header bytes {[s[0] for s in sizes]}, table bytes {sum(s[1] for s in sizes)}")
