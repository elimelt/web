"""Checks the three stores printed in the note against a plain dict, on random
operations, and records the short bash session. Run: python3 -m unittest -v"""
import os, random, subprocess, tempfile, unittest
from pathlib import Path

from hashed import Hashed
from sorted_later import SortedLater

HERE = Path(__file__).parent


class Stores(unittest.TestCase):
    def test_hashed(self):
        r = random.Random(1)
        with tempfile.TemporaryDirectory() as d:
            store, truth = Hashed(d + "/f"), {}
            for i in range(20000):
                k = f"k{r.randrange(500)}"
                if r.random() < 0.5:
                    v = f"v,{i}"
                    store.set(k, v)
                    truth[k] = v
                else:
                    self.assertEqual(store.get(k), truth.get(k))
            store.file.close()

    def test_sorted_later(self):
        for seed in range(30):
            r = random.Random(seed)
            store, truth = SortedLater(r.randint(1, 20)), {}
            for i in range(3000):
                k = f"k{r.randrange(200)}"
                p = r.random()
                if p < 0.5:
                    store.set(k, i)
                    truth[k] = i
                elif p < 0.95:
                    self.assertEqual(store.get(k), truth.get(k))
                elif len(store.files) > 1:
                    a = r.randrange(len(store.files) - 1)
                    store.merge(a, r.randint(a + 2, len(store.files)))
                for f in store.files:
                    ks = [k for k, _ in f]
                    self.assertEqual(ks, sorted(set(ks)))

    def test_merge_order_matters(self):
        """The first of several equal keys is the newest only because files are newest first."""
        s = SortedLater(1)
        s.set("a", "old"); s.set("a", "new")
        s.merge(0, 2)
        self.assertEqual(s.files, [[("a", "new")]])

    def test_bash(self):
        with tempfile.TemporaryDirectory() as d:
            out = subprocess.run(
                ["bash", "-c", f". {HERE}/database.sh; db_set oslo rain; db_set lima fog; db_set oslo snow; db_get oslo; cat database"],
                cwd=d, capture_output=True, text=True, check=True).stdout
            self.assertEqual(out, "snow\noslo,rain\nlima,fog\noslo,snow\n")


if __name__ == "__main__":
    unittest.main()
