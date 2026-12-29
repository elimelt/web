"""python3 -m unittest test_beam_search

beam_search.py against two others: the translation model's own searches, as
recorded for one sentence at widths 1 to 8, and all texts of a small random
model written out.
"""
import itertools, json, random, unittest
from beam_search import beam_search, per_token, total


class Recorded(unittest.TestCase):
    def test_widths_1_to_8(self):
        d = json.load(open("beam-figure.json", encoding="utf-8"))
        nodes, names = d["nodes"], d["vocab"]
        table = {}
        for n in nodes:
            text, at = (), n
            while at["parent"] >= 0:
                text, at = (at["token"],) + text, nodes[at["parent"]]
            table[text] = {"</s>": n["eos"], **dict(n["next"])}
        for k in range(1, 9):
            live = [(tuple(h) + ("</s>",), s) for h, s in d["live"][str(k)]]
            for score in (total, per_token):
                got = beam_search(table.__getitem__, k, d["max_len"], score)
                want = max(live, key=score)
                self.assertEqual(got[0], want[0], (k, score))
                self.assertAlmostEqual(got[1], want[1], places=2)
        self.assertEqual(names[0], "</s>")


class WrittenOut(unittest.TestCase):
    def test_a_beam_as_wide_as_the_tree_finds_the_best(self):
        import math
        for seed in range(200):
            rng = random.Random(seed)
            seen = {}

            def model(text):
                if text not in seen:
                    p = [rng.random() ** 3 + 1e-3 for _ in range(3)]
                    names = ("a", "b", "</s>")
                    seen[text] = {"</s>": 0.0} if len(text) == 4 else {
                        t: math.log(x / sum(p)) for t, x in zip(names, p)}
                return seen[text]

            every = []
            for n in range(5):
                for text in itertools.product("ab", repeat=n):
                    s = sum(model(text[:i])[text[i]] for i in range(n))
                    every.append((text + ("</s>",), s + model(text)["</s>"]))
            self.assertAlmostEqual(sum(math.exp(s) for _, s in every), 1)
            got = beam_search(model, 99, 5, total)
            self.assertAlmostEqual(got[1], max(s for _, s in every))
            one = beam_search(model, 1, 5, total)
            self.assertLessEqual(one[1], got[1] + 1e-12)


if __name__ == "__main__":
    unittest.main()
