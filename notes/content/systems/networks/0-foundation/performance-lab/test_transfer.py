"""transfer.py against the event-driven simulation in model_reference.py.

    python3 test_transfer.py
"""

import contextlib
import io
import random

with contextlib.redirect_stdout(io.StringIO()):
    from model_reference import simulate
from transfer import DATA, transfer_time

rng = random.Random(1)
for _ in range(400):
    rate = 10 ** rng.uniform(0, 4)      # Mbit/s
    rtt = 10 ** rng.uniform(-1, 3)      # ms
    window = rng.choice([1, 3, 10, 10, 10, 64, 1000])
    packets = round(10 ** rng.uniform(0, 3.7))
    new = rng.random() < 0.6
    want = simulate(rate, rtt, window, "fresh" if new else "open", packets * DATA)
    got = transfer_time(packets * DATA, rate * 1e6, rtt / 1e3, window, new) * 1e3
    assert abs(got - want) < 1e-6 * want, (rate, rtt, window, packets, new, got, want)
print("400 random transfers agree with the event-driven simulation")
