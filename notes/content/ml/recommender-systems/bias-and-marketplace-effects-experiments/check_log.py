"""Ask a log whether a new model beats the old one, and how much it knows."""


def mean(rows):
    """Average reward, each row counted 1 / p times."""
    weight = sum(1 / r.p for r in rows)
    return sum(r.reward / r.p for r in rows) / weight


def gain(log, old, new):
    """Estimated gain, and the number of rows behind it."""
    differ = [r for r in log
              if new(r.x) != old(r.x)]
    ours = [r for r in differ if r.shown == new(r.x)]
    theirs = [r for r in differ if r.shown == old(r.x)]
    if not ours or not theirs:
        return None, 0
    share = len(differ) / len(log)
    return share * (mean(ours) - mean(theirs)), len(ours)
