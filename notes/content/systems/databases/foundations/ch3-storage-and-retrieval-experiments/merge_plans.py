"""The fewest batch writes that get 16 batches to disk while a read never has
to open more than K files. A merge rewrites a file and every newer one. Tries
every plan: all file layouts reachable, batch by batch.
Run: python3 -I merge_plans.py"""

BATCHES = 16


def best(limit, batches=BATCHES):
    layouts = {(): 0}
    for _ in range(batches):
        after = {}
        todo = [(files + (1,), cost + 1) for files, cost in layouts.items()]
        while todo:
            files, cost = todo.pop()
            if cost >= after.get(files, 1e9):
                continue
            after[files] = cost
            for i in range(len(files) - 1):
                size = sum(files[i:])
                todo.append((files[:i] + (size,), cost + size))
        layouts = {f: c for f, c in after.items() if len(f) <= limit}
    return min(layouts.values())


for limit in (1, 2, 3, 4, 6, 16):
    total = best(limit)
    print(f"at most {limit:2} files: {total:3} writes, {total / BATCHES:.1f} per batch")
