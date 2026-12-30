"""How often does the pager go off with nothing wrong? Ten thousand runs of a worse service."""
import numpy as np

N, LEVEL, TRUE = 1000, 100, 0.05


def false_alarm(rate, runs=10_000):
    rng = np.random.default_rng(0)
    draws = rng.random((runs, N))
    failed = (draws < rate).sum(axis=1)

    # How many times likelier each run is
    # at the true rate than at this one.
    good = N - failed
    weight = (
        (TRUE / rate) ** failed
        * ((1 - TRUE) / (1 - rate)) ** good
    )

    value = weight * (failed >= LEVEL)
    error = value.std() / runs**0.5
    return value.mean(), error


if __name__ == "__main__":
    for rate in (0.05, 0.10, 0.15):
        estimate, error = false_alarm(rate)
        print(f"{rate:.2f}  {estimate:.1e} ± {error:.1e}")
