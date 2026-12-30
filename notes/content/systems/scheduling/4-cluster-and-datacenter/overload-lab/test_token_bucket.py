"""python3 -m unittest test_token_bucket (from this folder)"""
import random
import unittest
from fractions import Fraction

from token_bucket import TokenBucket


class TokenBucketTest(unittest.TestCase):
    def test_burst_then_rate(self):
        b = TokenBucket(Fraction(10), Fraction(5))
        self.assertEqual([b.admit(Fraction(0)) for _ in range(7)], [True] * 5 + [False] * 2)
        self.assertFalse(b.admit(Fraction(9, 100)))
        self.assertTrue(b.admit(Fraction(1, 10)))

    def test_never_more_than_burst_plus_rate_in_any_window(self):
        rng = random.Random(1)
        for _ in range(50):
            rate, burst = Fraction(rng.randint(1, 20)), Fraction(rng.randint(1, 10))
            b, now, admitted = TokenBucket(rate, burst), Fraction(0), []
            for _ in range(200):
                now += Fraction(rng.randint(0, 100), 1000)
                if b.admit(now):
                    admitted.append(now)
            for i, start in enumerate(admitted):
                for j in range(i, len(admitted)):
                    self.assertLessEqual(j - i + 1, burst + rate * (admitted[j] - start))


if __name__ == "__main__":
    unittest.main()
