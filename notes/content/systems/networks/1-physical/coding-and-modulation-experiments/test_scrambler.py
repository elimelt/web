"""python3 -m unittest test_scrambler"""
import random
import unittest

from attack import flat, sonet
from scrambler import descramble, scramble


class Scrambler(unittest.TestCase):
    def setUp(self):
        rng = random.Random(58)
        self.data = [rng.getrandbits(1) for _ in range(2000)]
        self.a = [rng.getrandbits(1) for _ in range(58)]
        self.b = [rng.getrandbits(1) for _ in range(58)]

    def test_round_trip(self):
        line = list(scramble(self.data, self.a))
        self.assertEqual(list(descramble(line, self.a)), self.data)

    def test_a_receiver_with_the_wrong_state_is_right_after_58_bits(self):
        line = list(scramble(self.data, self.a))
        got = list(descramble(line, self.b))
        self.assertNotEqual(got[:58], self.data[:58])
        self.assertEqual(got[58:], self.data[58:])

    def test_one_bad_line_bit_spoils_three(self):
        line = list(scramble(self.data, self.a))
        line[500] ^= 1
        got = list(descramble(line, self.a))
        self.assertEqual([i for i in range(2000) if got[i] != self.data[i]], [500, 539, 558])

    def test_zeros_get_edges(self):
        self.assertLess(flat(list(scramble([0] * 100_000, self.a))), 40)

    def test_sonet_sequence(self):
        s = sonet(254)
        self.assertEqual(s[:127], s[127:])
        self.assertEqual(s[:14], [1] * 7 + [0] * 6 + [1])


if __name__ == "__main__":
    unittest.main()
