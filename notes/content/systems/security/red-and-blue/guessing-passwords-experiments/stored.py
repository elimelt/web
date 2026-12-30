"""Storing and checking a password with a slow hash. Run: python3 stored.py > stored.txt"""
import hashlib
import hmac
import os


def slow_hash(password, salt, n):
    return hashlib.scrypt(
        password.encode(), salt=salt,
        n=n, r=8, p=1, maxmem=256 * 2**20)


def store(password, n=2**17):
    salt = os.urandom(16)
    # Everything but the password is kept.
    return n, salt, slow_hash(password, salt, n)


def check(password, record):
    n, salt, kept = record
    again = slow_hash(password, salt, n)
    return hmac.compare_digest(kept, again)


if __name__ == "__main__":
    same = "tin teapot"
    print("Two people chose the same password.")
    print("\nSHA-256, no salt")
    for who in ("dorrit", "ximun"):
        print(f"{who:8}{hashlib.sha256(same.encode()).hexdigest()[:24]}...")
    print("\nscrypt, own salt each")
    records = {who: store(same) for who in ("dorrit", "ximun")}
    for who, (n, salt, kept) in records.items():
        print(f"{who:8}{salt.hex()[:8]}... {kept.hex()[:12]}...")

    old = store(same, n=2**14)
    assert check(same, old) and all(check(same, r) for r in records.values())
    assert not check("tin teapots", old) and not check("", old)
    assert records["dorrit"][2] != records["ximun"][2]
