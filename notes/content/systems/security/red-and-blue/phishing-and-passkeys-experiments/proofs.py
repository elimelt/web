"""What goes into a six-digit code, and what goes into a passkey's answer.

The code is RFC 6238 with its defaults, checked against the RFC's own table. The
signature is a toy made for this note: a Schnorr signature over a 61-bit group with
a four-line hash that is no good for anything but showing which words were signed.
Everything runs inside this one process. Writes proofs.json, which the figure's
tests compare with.
"""
import hmac
import json
from pathlib import Path


def code(secret, now):
    """The six digits for this half minute (RFC 6238)."""
    step = int(now) // 30
    mac = hmac.digest(secret, step.to_bytes(8, "big"), "sha1")
    at = mac[-1] & 15
    number = int.from_bytes(mac[at:at + 4], "big")
    return f"{(number & 0x7FFFFFFF) % 1_000_000:06}"


def passkey(key, challenge, name):
    """What a browser showing the site `name` sends back."""
    said = f"{challenge} for {name}"
    return said, sign(key, said)


def accepts(public, challenge, said, signature):
    """What the real site, staff.example, checks."""
    return (said == f"{challenge} for staff.example"
            and verify(public, said, signature))


# The toy signature. Q is prime, P = 2Q + 1 is prime, and 4 has order Q.
Q = 1152921504606849959
P = 2 * Q + 1


def mix(text):
    """FNV-1a, 64 bits, then into the group. Not a cryptographic hash."""
    h = 0xCBF29CE484222325
    for byte in text.encode():
        h = (h ^ byte) * 0x100000001B3 % 2**64
    return h % Q


def sign(key, text):
    nonce = mix(f"{key}/{text}") or 1
    e = mix(f"{pow(4, nonce, P)}/{text}")
    return e, (nonce + key * e) % Q


def verify(public, text, signature):
    e, s = signature
    r = pow(4, s, P) * pow(public, Q - e, P) % P
    return e == mix(f"{r}/{text}")


def main():
    # RFC 6238, appendix B, SHA-1, last six of the eight digits it prints.
    seed = b"12345678901234567890"
    table = {59: "94287082", 1111111109: "07081804", 1111111111: "14050471",
             1234567890: "89005924", 2000000000: "69279037", 20000000000: "65353130"}
    for now, digits in table.items():
        assert code(seed, now) == digits[2:], now

    # Entering a code twice in its half minute gives the same digits; the next has others.
    assert code(seed, 30) == code(seed, 59) != code(seed, 60)

    key = 271828182845904523
    public = pow(4, key, P)
    rows = []
    for title, page, edit in [
        ("on the real site", "staff.example", None),
        ("on another page, if a browser signed there", "other.example", None),
        ("the same, with the name changed on the way", "other.example", "7Q4x for staff.example"),
    ]:
        said, signature = passkey(key, "7Q4x", page)
        said = edit or said
        rows.append({"case": title, "said": said, "signature": [str(n) for n in signature],
                     "fits": verify(public, said, signature),
                     "accepted": accepts(public, "7Q4x", said, signature)})
    # Yesterday's answer from the right page: right name, old challenge.
    said, signature = passkey(key, "7Q4x", "staff.example")
    rows.append({"case": "an old answer, sent again", "said": said, "signature": [str(n) for n in signature],
                 "fits": verify(public, said, signature), "accepted": accepts(public, "K2mu", said, signature)})
    assert [r["accepted"] for r in rows] == [True, False, False, False]
    assert [r["fits"] for r in rows] == [True, True, False, True]

    out = {"code_at_59": code(seed, 59), "public": str(public), "key": str(key), "answers": rows}
    Path(__file__).with_name("proofs.json").write_text(json.dumps(out, indent=1) + "\n")
    print(f"six codes of RFC 6238 match; at 59 seconds the code is {out['code_at_59']}")
    for r in rows:
        print(f"{r['case']:<45} {r['said']:<24} signature fits: {str(r['fits']):<6} accepted: {r['accepted']}")


if __name__ == "__main__":
    main()
