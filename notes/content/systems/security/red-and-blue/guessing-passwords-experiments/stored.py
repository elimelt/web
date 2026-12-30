"""Storing and checking a password with a slow hash. Run: python3 stored.py > stored.txt"""
import hashlib
import os

from cryptography.exceptions import InvalidKey
from cryptography.hazmat.primitives.kdf.argon2 import Argon2id


def store(password):
    slow = Argon2id(
        salt=os.urandom(16), length=32,
        memory_cost=19 * 1024,  # in KiB
        iterations=2, lanes=1)
    return slow.derive_phc_encoded(
        password.encode())


def check(password, record):
    try:
        Argon2id.verify_phc_encoded(
            password.encode(), record)
    except InvalidKey:
        return False
    return True


if __name__ == "__main__":
    same = "tin teapot"
    print("Two people chose the same password.")
    print("\nSHA-256, no salt")
    for who in ("dorrit", "ximun"):
        print(f"{who:8}{hashlib.sha256(same.encode()).hexdigest()[:24]}...")
    print("\nArgon2id, own salt each")
    records = {who: store(same) for who in ("dorrit", "ximun")}
    for who, record in records.items():
        salt, kept = record.split("$")[4:]
        print(f"{who:8}salt {salt[:6]}  hash {kept[:8]}...")

    assert all(check(same, r) for r in records.values())
    assert not any(check(p, r) for r in records.values() for p in ("tin teapots", ""))
    # The settings travel with the record, so one made at another price still checks.
    other = Argon2id(salt=os.urandom(16), length=32, memory_cost=65536, iterations=3, lanes=4)
    assert check(same, other.derive_phc_encoded(same.encode()))
    salts, hashes = zip(*(r.split("$")[4:] for r in records.values()))
    assert len(set(salts)) == len(set(hashes)) == 2
