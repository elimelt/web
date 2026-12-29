"""Draw vectors from the origin. Last run with Matplotlib 3.11.2."""
import numpy as np


def arrows(*vs):
    """Draw 2-D or 3-D vectors from the origin."""
    import matplotlib.pyplot as plt
    vs = np.array(vs, dtype=float)
    d = vs.shape[1]
    proj = "3d" if d == 3 else None
    fig, ax = plt.subplots(subplot_kw={"projection": proj})
    for v in vs:
        ax.plot(*zip(np.zeros(d), v), "-o")
    ax.set_aspect("equal")
    ax.grid(True)
    return ax
