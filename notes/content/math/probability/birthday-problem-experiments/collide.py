# Two files whose Git names begin with the same digits.
# python3 collide.py 12 birthday-problem
import sys
from hashlib import sha1

DIGITS = int(sys.argv[1])
START = sys.argv[2]


def name(text):
    # What `git hash-object` gives, cut to DIGITS.
    data = b"blob %d\0%s" % (len(text), text.encode())
    return sha1(data).hexdigest()[:DIGITS]


# Each name is the content of the next file.
slow = name(START)
fast = name(slow)
while slow != fast:
    slow = name(slow)
    fast = name(name(fast))

# Walk again from the start, in step with fast.
slow = START
while name(slow) != name(fast):
    slow, fast = name(slow), name(fast)

print(slow, fast, "are both named", name(slow))
