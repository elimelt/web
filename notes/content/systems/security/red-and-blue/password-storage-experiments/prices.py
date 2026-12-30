"""What one check of one password costs, on one core.

Run: quiet.sh python3 prices.py > prices.json
Each way of storing a password is timed on a fixed, made-up password, in five
rounds that take turns, so that a busy spell can't fall on one way alone.
"""
import hashlib
import json
import os
import platform
import statistics
import time

from cryptography.hazmat.primitives.kdf.argon2 import Argon2id

PASSWORD = b"made up for this test"
SALT = bytes(range(16))
MIB = 1024 * 1024


def sha256():
    return hashlib.sha256(SALT + PASSWORD).digest()


def pbkdf2():
    return hashlib.pbkdf2_hmac("sha256", PASSWORD, SALT, 600_000)


def scrypt():
    return hashlib.scrypt(PASSWORD, salt=SALT, n=2**17, r=8, p=1, maxmem=256 * MIB, dklen=32)


def argon2id():
    return Argon2id(salt=SALT, length=32, iterations=2, lanes=1, memory_cost=19456).derive(PASSWORD)


def seconds(check, repeats):
    """Seconds for one call, averaged over `repeats` calls."""
    start = time.perf_counter()
    for _ in range(repeats):
        check()
    return (time.perf_counter() - start) / repeats


ROUNDS, RUNS = 5, 7

if __name__ == "__main__":
    os.sched_setaffinity(0, {max(os.sched_getaffinity(0))})
    ways = {
        "sha256": (sha256, 200_000, "SHA-256 with a salt, once", 0),
        "pbkdf2": (pbkdf2, 1, "PBKDF2-HMAC-SHA256, 600,000 iterations", 0),
        "scrypt": (scrypt, 1, "scrypt, N=2^17, r=8, p=1", 128 * 2**17 * 8),
        "argon2id": (argon2id, 1, "Argon2id, m=19456 KiB, t=2, p=1", 19456 * 1024),
    }
    times = {name: [] for name in ways}
    for _ in range(ROUNDS):
        for name, (check, repeats, *_) in ways.items():
            check()
            times[name] += [seconds(check, repeats) for _ in range(RUNS)]
    prices = {}
    for name, (_, _, what, memory) in ways.items():
        s = times[name]
        prices[name] = {
            "what": what,
            "seconds": float(f"{statistics.median(s):.3g}"),
            "fastest": float(f"{min(s):.3g}"),
            "slowest": float(f"{max(s):.3g}"),
            "memory_bytes": memory,
        }
    cpu = next(l.split(":")[1].strip() for l in open("/proc/cpuinfo") if l.startswith("model name"))
    print(json.dumps({"cpu": cpu, "python": platform.python_version(), "runs": ROUNDS * RUNS, "prices": prices}, indent=2))
