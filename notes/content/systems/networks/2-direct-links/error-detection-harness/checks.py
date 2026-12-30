"""The receivers the note prints. test_checks.py compares them with codes.py."""


def checksum_ok(words):
    total = sum(words)
    while total > 0xFFFF:
        # a carry out of the top is added at the bottom
        total = (total & 0xFFFF) + (total >> 16)
    return total == 0xFFFF


G = 0b10001000000100001


def crc_ok(bits):
    rest = 0
    for bit in bits:
        rest = rest << 1 | bit
        if rest > 0xFFFF:
            rest ^= G
    return rest == 0


def syndrome(word):
    s = 0
    for place, bit in enumerate(word):
        if bit:
            s ^= place
    return s


def repair(word):
    s = syndrome(word)
    if s:
        word[s] ^= 1


def protect(word):
    # places 1, 2, 4 and 8 arrive empty
    s = syndrome(word)
    for check in 1, 2, 4, 8:
        if s & check:
            word[check] = 1
