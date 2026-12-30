"""The figure's numbers, worked out in whole numbers and fractions as a second opinion.

Run: python3 times.py > times.json
"""
import json
from fractions import Fraction

# Guesses a second on one graphics card. Both are round numbers, not measurements of ours:
# "many billions" for a fast hash is NIST's, and the slow settings are made to allow
# fewer than 10,000. PBKDF2's can be checked: each iteration is two steps of SHA-256.
FAST, SLOW = 10**10, 10**4
CHOICES = {
    "common": 10_000,
    "pin": 10**6,
    "words4": 7776**4,
    "chars8": 94**8,
    "words6": 7776**6,
    "chars16": 94**16,
}

out = {}
for speed, rate in (("fast", FAST), ("slow", SLOW)):
    for name, n in CHOICES.items():
        for cards in (1, 1000):
            out[f"{speed} {name} {cards}"] = float(Fraction(n, 2 * rate * cards))
print(json.dumps({
    "seconds_for_half": out,
    "possibilities": {k: str(v) for k, v in CHOICES.items()},
    "pbkdf2_a_second_from_fast": FAST // (600_000 * 2),
    # Argon2id with t passes moves (3t - 1) times its memory; a card of 2022 moved 960 GB a second.
    "argon2id_bytes_moved": 19456 * 1024 * 5,
    "argon2id_a_second_from_bandwidth": 960 * 10**9 // (19456 * 1024 * 5),
    # What Have I Been Pwned loaded in November 2025 alone, spread over all five-digit starts.
    "leaked_passwords_per_start": round(1_300_000_000 / 16**5),
}, indent=1))
