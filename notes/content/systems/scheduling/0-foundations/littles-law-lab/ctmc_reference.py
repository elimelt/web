#!/usr/bin/env python3
"""Independent reference for the figure's mean-value analysis (MVA).

Builds the continuous-time Markov chain of a closed network with N clients:
a think station (infinite server, mean Z), a fixed delay (infinite server,
mean d0), a CPU station (one FCFS server, mean D_cpu) and an io station
(m FCFS servers, mean D_io), all exponential. It solves for the stationary
distribution directly and prints throughput and response time for each N.
The figure's MVA must agree with it, since the network has product form.

  python3 ctmc_reference.py
"""
import itertools, json
import numpy as np


def solve(N, Z, d0, dcpu, dio, m):
    # state: (think, delay, cpu, io) counts summing to N
    states = [s for s in itertools.product(range(N + 1), repeat=4) if sum(s) == N and (Z > 0 or s[0] == 0)]
    idx = {s: i for i, s in enumerate(states)}
    Q = np.zeros((len(states), len(states)))
    for s, i in idx.items():
        t, d, c, o = s
        moves = []
        if t: moves.append(((t - 1, d + 1, c, o), t / Z))          # think -> delay
        if d: moves.append(((t, d - 1, c + 1, o), d / d0))         # delay -> cpu
        if c: moves.append(((t, d, c - 1, o + 1), 1 / dcpu))       # cpu -> io
        if o and Z > 0: moves.append(((t + 1, d, c, o - 1), min(o, m) / dio))  # io -> think
        if o and Z == 0: moves.append(((t, d + 1, c, o - 1), min(o, m) / dio))  # io -> delay (no think)
        for s2, r in moves:
            Q[i, idx[s2]] += r
            Q[i, i] -= r
    A = np.vstack([Q.T, np.ones(len(states))])
    b = np.zeros(len(states) + 1); b[-1] = 1
    p = np.linalg.lstsq(A, b, rcond=None)[0]
    X = sum(p[i] * min(s[3], m) / dio for s, i in idx.items())
    return X, N / X - Z


cases = []
for (Z, d0, dcpu, dio, m) in [(10, 1.5, 2.2, 6.4, 2), (10, 1.5, 2.2, 6.4, 4), (0, 0.5, 3, 3, 1), (25, 2, 1, 9, 3)]:
    for N in [1, 2, 3, 5, 8, 12]:
        X, R = solve(N, Z, d0, dcpu, dio, m)
        cases.append(dict(N=N, Z=Z, d0=d0, dcpu=dcpu, dio=dio, m=m, X_per_ms=X, R_ms=R))
print(json.dumps(cases, indent=1))
