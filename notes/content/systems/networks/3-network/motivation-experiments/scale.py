"""The arithmetic of one switched network for everybody. python3 scale.py

Made up: every machine sends one broadcast a minute, in the smallest Ethernet
frame. 64 bytes plus 20 of preamble and gap take 672 bits on the wire.
3.1 billion is the number of IPv4 addresses announced in January 2026.
"""
for name, n in [("a home", 10), ("an office", 1_000), ("a campus", 100_000), ("the Internet", 3_100_000_000)]:
    per_s = n / 60
    print(f"{name}: {n:,} lines in every switch, {per_s:,.2f} broadcasts/s, {per_s * 672 / 1e6:,.4f} Mbit/s to every machine")
print("a table of 288,000 lines is full at", f"{288_000 / 60 * 672 / 1e6:.1f} Mbit/s of broadcasts")
print("IPv4 addresses per route:", round(3.1e9 / 1.05e6))
