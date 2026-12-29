"""Checks share.py, the listing in the note. Run: python3 -m unittest test_share"""
import random
import unittest
from fractions import Fraction as F
from itertools import combinations

from editor import editor
from share import Stride, lottery


def start(tickets):
    s = Stride()
    for task, n in tickets.items():
        s.join(task, n)
    return s


class Shares(unittest.TestCase):
    def test_whole_cycles_are_exact(self):
        for w in [(3, 1), (3, 2, 1), (5, 5, 1), (7, 3, 2, 2)]:
            t = dict(zip("ABCD", w))
            s = start(t)
            ran = [s.run() for _ in range(3 * sum(w))]
            self.assertEqual({k: ran.count(k) for k in t}, {k: 3 * n for k, n in t.items()})

    def test_pairs_stay_within_a_quantum(self):
        rng = random.Random(1)
        worst = 0
        for _ in range(300):
            t = {k: rng.randint(1, 40) for k in range(rng.randint(2, 9))}
            s, got = start(t), dict.fromkeys(t, 0)
            for _ in range(400):
                got[s.run()] += 1
                for i, j in combinations(t, 2):
                    e = abs(got[i] - F((got[i] + got[j]) * t[i], t[i] + t[j]))
                    self.assertLessEqual(e, F(max(t[i], t[j]), t[i] + t[j]))
                    worst = max(worst, e)
        self.assertGreater(worst, 0.9)

    def test_heavy_task_runs_in_a_burst(self):
        s = start({"A": 8, **dict.fromkeys("bcdefghi", 1)})
        self.assertEqual("".join(s.run() for _ in range(16)), "AAAAAAAAbcdefghi")

    def test_a_crowd_lets_the_big_task_get_far_ahead(self):
        s = start({"A": 100, **{i: 1 for i in range(100)}})
        self.assertEqual([s.run() for _ in range(100)].count("A"), 100)  # 50 were its due

    def test_an_editor_gets_its_tenth_but_slowly(self):
        for turn, took in [(F(1, 4), 3), (F(10), 7.7)]:
            share, mean = editor(turn, until=5000)
            self.assertAlmostEqual(share, 0.1, delta=0.001)
            self.assertAlmostEqual(mean, took, delta=0.05)

    def test_turns_are_due_like_a_sorted_list(self):
        """Independent reference: turn c of a task is due at c / tickets; stride is that list, sorted."""
        t = {"A": 5, "B": 3, "C": 2}
        s = start(t)
        ran = [s.run() for _ in range(200)]
        order = sorted((F(c, n), i, k) for i, (k, n) in enumerate(t.items()) for c in range(1, 300))
        self.assertEqual(ran, [k for _, _, k in order[:200]])

    def test_newcomer_due_at_zero_stops_the_others(self):
        s = start({"A": 2, "B": 1})
        for _ in range(30):
            s.run()
        self.assertEqual(s.now, 10)
        s.join("C", 3, wait=F(1, 3) - s.now)
        ran = "".join(s.run() for _ in range(60))
        self.assertEqual(len(ran) - len(ran.lstrip("C")), 31)

    def test_sleeping_changes_nothing(self):
        s = start({"A": 3, "B": 2, "C": 1})
        for _ in range(8):
            s.run()
        before = s.due["C"] - s.now
        kept = s.leave("C")
        for _ in range(50):
            s.run()
        s.join("C", 1, kept)
        self.assertEqual(s.due["C"] - s.now, before)

    def test_lottery_spread_is_binomial(self):
        rng, k, runs = random.Random(3), 400, 3000
        wins = [sum(lottery({"A": 3, "B": 1}, rng) == "A" for _ in range(k)) for _ in range(runs)]
        mean = sum(wins) / runs
        var = sum((w - mean) ** 2 for w in wins) / runs
        self.assertAlmostEqual(mean / k, 0.75, delta=0.005)
        self.assertAlmostEqual(var / (k * 0.75 * 0.25), 1, delta=0.1)


if __name__ == "__main__":
    unittest.main()
