import numpy as np

def node_voltages(resistors, fixed):
    """KCL at every node. resistors: (node, node, ohms)."""
    ends = [n for a, b, _ in resistors for n in (a, b)]
    names = sorted(set(ends))
    at = {n: k for k, n in enumerate(names)}
    G = np.zeros((len(at), len(at)))
    rhs = np.zeros(len(at))
    for a, b, ohms in resistors:
        i, j = at[a], at[b]
        G[i, i] += 1 / ohms
        G[j, j] += 1 / ohms
        G[i, j] -= 1 / ohms
        G[j, i] -= 1 / ohms
    # a source or ground sets its node
    for n, volts in fixed.items():
        G[at[n]] = 0
        G[at[n], at[n]] = 1
        rhs[at[n]] = volts
    return dict(zip(names, np.linalg.solve(G, rhs)))
