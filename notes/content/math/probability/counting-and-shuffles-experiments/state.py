"""Works out the state of Python's random from 624 of its 32-bit numbers, then
deals its next shuffle. No seed is searched for. python3 state.py > state.txt"""
import random


def undo_right(y, shift):
    x = y
    for _ in range(32 // shift + 1):
        x = y ^ x >> shift
    return x


def undo_left(y, shift, mask):
    x = y
    for _ in range(32 // shift + 1):
        x = y ^ (x << shift & mask)
    return x & 0xFFFFFFFF


def word(y):
    """Undo the mixing that the generator puts on a word of its state."""
    y = undo_right(y, 18)
    y = undo_left(y, 15, 0xEFC60000)
    y = undo_left(y, 7, 0x9D2C5680)
    return undo_right(y, 11)


right = 0
for _ in range(1000):
    dealer = random.Random()  # seeded by the operating system
    seen = [dealer.getrandbits(32) for _ in range(624)]
    copy = random.Random()
    copy.setstate((3, (*map(word, seen), 624), None))
    a, b = list(range(52)), list(range(52))
    dealer.shuffle(a)
    copy.shuffle(b)
    right += a == b
print("624 numbers of 32 bits seen, next shuffle of 52 cards foretold:", right, "of 1000 times")
