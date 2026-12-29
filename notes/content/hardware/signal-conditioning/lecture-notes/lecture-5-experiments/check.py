"""Recomputes the numbers printed in lecture 5. python3 check.py > check.txt"""
import numpy as np


def par(a, b):
    return a * b / (a + b)


def line(inner):
    """Open-circuit volts, short-circuit amps and their ratio.

    inner(v) gives amps out of the terminals held at v volts.
    """
    short = inner(0.0)
    slope = inner(1.0) - short
    return -short / slope, short, -1 / slope


print("divider: V, A, ohms", line(lambda v: (12 - v) / 4e3 - v / 12e3))
for load in (1e3, 3e3, 6e3, 30e3):
    short_way = 9 * load / (3e3 + load)
    long_way = 12 * par(12e3, load) / (4e3 + par(12e3, load))
    print(f"load {load:.0f}: {short_way:.4f} V, the long way {long_way:.4f} V")

# across the 4 kOhm resistor, supply end up
print("ends of the 4 kOhm:", line(lambda v: (12 - v) / 12e3 - v / 4e3))
# heat inside, mW: 9 V behind 3k, the divider, 3 mA beside 3k
print("heat, nothing connected:", 0.0, 144 / 16e3 * 1e3, round(0.003**2 * 3e3 * 1e3, 6))
print("heat, shorted:", 81 / 3e3 * 1e3, 144 / 4e3 * 1e3, 0.0)
print("lost, R_L / R_th = 10, 100, 1000:", [round(100 / (1 + k), 2) for k in (10, 100, 1000)], "%")
print("sensor, two readings:", round(10e3 * (0.500 / 0.455 - 1), 1), "ohms")
print("most power into a load:", max((81 * r / (3e3 + r) ** 2 * 1e3, r) for r in np.arange(100, 20000, 100.0)))


# 9 V behind 3 kOhm; a source adds 99 times the resistor's current at the output
def follower(v):
    i = (9 - v) / 3e3
    return i + 99 * i


print("dependent source on:", line(follower))
print("dependent source off:", line(lambda v: (9 - v) / 3e3))
