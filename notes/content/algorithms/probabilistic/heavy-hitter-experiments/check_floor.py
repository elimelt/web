"""Space-Saving on the figure's recorded stream, apart from the figure's own code.

  python3 check_floor.py > check_floor.txt

For each number of counters: the smallest count, pages listed at 1% of the
views, pages certain (count less what was taken over), and how many of the
pages that truly have 1% are listed. The figure's tests compare with the output.
"""
import gzip
import heapq
import json
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
raw = np.frombuffer(gzip.open(os.path.join(HERE, "stream.u16.gz")).read(), dtype="<u2")
pages, views = raw[: len(raw) // 2].tolist(), raw[len(raw) // 2:].tolist()
true = np.bincount(pages, views).astype(int)
total = int(true.sum())
line = total / 100


def space_saving(m):
    count, taken, heap = {}, {}, []
    for x, c in zip(pages, views):
        if x not in count:
            taken[x] = 0
            if len(count) == m:
                while count.get(heap[0][1]) != heap[0][0]:
                    heapq.heappop(heap)
                taken[x], y = heapq.heappop(heap)
                del count[y], taken[y]
        count[x] = count.get(x, taken[x]) + c
        heapq.heappush(heap, (count[x], x))
    return count, taken


print(json.dumps({"records": len(pages), "pages": len(true), "views": total, "line": line, "heavy": int((true >= line).sum())}))
print("counters floor listed certain found")
for m in range(36, 129):
    count, taken = space_saving(m)
    assert sum(count.values()) == total
    listed = [x for x in count if count[x] >= line]
    certain = [x for x in listed if count[x] - taken[x] >= line]
    assert all(count[x] - taken[x] <= true[x] <= count[x] for x in count) and all(true[x] >= line for x in certain)
    print(m, min(count.values()), len(listed), len(certain), sum(true[x] >= line for x in listed))
    if m == 64:
        extra = f"# at 64: {sum(true[x] == 1 for x in listed)} listed pages have one view, {sum(true[x] < 20 for x in listed)} have fewer than 20"
print(extra)
top = np.sort(true)[::-1]
print("# at 64, views outside the top j over 64 - j counters, least:", min((round((total - top[:j].sum()) / (64 - j)), j) for j in range(64)))
