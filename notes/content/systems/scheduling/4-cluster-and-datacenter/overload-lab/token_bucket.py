class TokenBucket:
    def __init__(self, rate, burst):
        # tokens added per second
        self.rate = rate
        # most it can hold
        self.burst = burst
        self.tokens = burst
        self.last = 0.0

    def admit(self, now):
        passed = now - self.last
        self.tokens = min(
            self.burst,
            self.tokens + passed * self.rate,
        )
        self.last = now
        if self.tokens < 1:
            return False
        self.tokens -= 1
        return True
