from collections import deque
from statistics import NormalDist, fmean, pstdev


class Accrual:
    def __init__(self, phi=8, window=1000, floor=0):
        # odds of 1 in 10**phi, in deviations
        self.z = -NormalDist().inv_cdf(10**-phi)
        self.gaps = deque(maxlen=window)
        self.floor = floor

    def heartbeat(self, gap):
        self.gaps.append(gap)

    def timeout(self):
        spread = max(pstdev(self.gaps), self.floor)
        return fmean(self.gaps) + self.z * spread
