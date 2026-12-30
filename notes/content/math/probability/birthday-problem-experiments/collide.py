# Two files whose Git names begin with the same digits.
# python3 collide.py 12 birthday-problem
import sys
from hashlib import sha1

DIGITS = int(sys.argv[1])
START = sys.argv[2]


def name(text):
    # As `git hash-object`, cut short.
    data = b"blob %d\0%s" % (len(text), text.encode())
    return sha1(data).hexdigest()[:DIGITS]


# A name is the next file's content.
slow = name(START)
fast = name(slow)
while slow != fast:
    slow = name(slow)
    fast = name(name(fast))

# Again from the start, in step.
slow = START
while slow != fast:
    files = slow, fast
    slow, fast = name(slow), name(fast)

print(*files, slow)
