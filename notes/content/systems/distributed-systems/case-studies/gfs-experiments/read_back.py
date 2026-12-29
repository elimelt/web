"""Reads one copy of a GFS file written by record appends.

A record is a length digit, four hex digits of checksum, and
the bytes they cover: the word, then a two-byte id.
"""
import zlib


def checksum(body):
    return b"%04x" % (zlib.crc32(body) & 0xFFFF)


def pack(id, word):
    body = (word + id).encode()
    return b"%d" % len(body) + checksum(body) + body


def read(data):
    found = {}
    i = 0
    while i < len(data):
        n = data[i] - ord("0")
        if not 1 <= n <= 9:
            i += 1
            continue
        crc = data[i + 1 : i + 5]
        body = data[i + 5 : i + 5 + n]
        key = i
        if checksum(body) != crc:
            i += 1
            continue
        key = body[-2:]
        found.pop(key, None)
        found[key] = body[:-2]
        i += 5 + n
    return list(found.values())
