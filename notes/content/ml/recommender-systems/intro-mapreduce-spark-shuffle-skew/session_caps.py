"""What long sessions cost in the whole goodbooks-10k file, and what capping them
loses. Same session rule as make_sessions.py. Output: session_caps.txt.

  python3 session_caps.py ratings.csv > session_caps.txt
"""
import sys

import numpy as np

a = np.loadtxt(sys.argv[1], delimiter=",", skiprows=1, dtype=np.int32)
user, book = a[:, 0], a[:, 1]
starts = np.r_[0, np.flatnonzero(np.diff(user)) + 1]
size = np.diff(np.r_[starts, len(user)]).astype(np.int64)
pairs = lambda n: n * (n - 1) // 2

multi = size >= 2
print("sessions with a pair:", multi.sum(), " median books:", int(np.median(size[multi])), " longest:", size.max())
print("records, one per pair in a session:", pairs(size).sum())
print("records, one per book in a session:", size[multi].sum())
history = np.bincount(user).astype(np.int64)
print("records if a user's whole history is one session:", pairs(history).sum(), " largest history:", history.max())
for n in (10, 20, 50):
    long = size > n
    print(f"sessions over {n} books: {long.sum() / multi.sum():.2%} of sessions, {pairs(size[long]).sum() / pairs(size).sum():.1%} of records")

def held(b):
    s = np.repeat(np.arange(len(size)), size)
    return set(s[book == b].tolist())

print("1984 with Animal Farm (books 13, 14):", len(held(13) & held(14)))

popular = np.argsort(-np.bincount(book, minlength=10001), kind="stable")[:1000]
row = np.full(10001, -1)
row[popular] = np.arange(1000)

def top_ten(cap, seed=0):
    """Ten most frequent companions of each of the 1,000 most-rated books."""
    rng = np.random.default_rng(seed)
    counts = np.zeros(1000 * 10001, np.int32)
    sent, keys = 0, []
    def flush():
        if keys:
            counts[:] += np.bincount(np.concatenate(keys), minlength=len(counts)).astype(np.int32)
            keys.clear()
    for k, i in enumerate(np.flatnonzero(multi)):
        b = book[starts[i]:starts[i] + size[i]]
        if len(b) > cap:
            b = rng.choice(b, cap, replace=False)
        x, y = np.triu_indices(len(b), 1)
        sent += len(x)
        for p, q in ((b[x], b[y]), (b[y], b[x])):
            p, q = row[p], q
            keys.append(p[p >= 0] * 10001 + q[p >= 0])
        if k % 100_000 == 0:
            flush()
    flush()
    return sent, np.argsort(-counts.reshape(1000, 10001), axis=1, kind="stable")[:, :10]

_, full = top_ten(10**9)
for cap in (50, 20, 10):
    for seed in (0, 1, 2) if cap == 20 else (0,):
        sent, kept = top_ten(cap, seed)
        same = np.mean([len(set(x) & set(y)) for x, y in zip(full.tolist(), kept.tolist())])
        print(f"at most {cap} random books per session (seed {seed}): {sent} records, {same:.2f} of the 10 companions unchanged")
