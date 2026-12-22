# Independent reference for the maze BFS figure: random grid mazes with a few
# sources, and each open cell's distance to the nearest source computed by
# Dijkstra's algorithm with unit weights (a heap, not a FIFO queue).
#   python3 maze-bfs.gen.py > maze-bfs.fixture.json
import heapq, json, random

rng = random.Random(20261222)
cases = []
for i in range(60):
    w, h = rng.randint(3, 24), rng.randint(3, 16)
    density = rng.choice([0.0, 0.15, 0.3, 0.45])
    wall = [rng.random() < density for _ in range(w * h)]
    open_cells = [u for u in range(w * h) if not wall[u]]
    k = min(len(open_cells), rng.randint(1, 4))
    sources = rng.sample(open_cells, k) if open_cells else []
    dist = [-1] * (w * h)
    heap = [(0, s) for s in sources]
    best = {s: 0 for s in sources}
    while heap:
        d, u = heapq.heappop(heap)
        if best.get(u) != d:
            continue
        dist[u] = d
        r, c = divmod(u, w)
        for rr, cc in ((r - 1, c), (r + 1, c), (r, c - 1), (r, c + 1)):
            if 0 <= rr < h and 0 <= cc < w:
                v = rr * w + cc
                if not wall[v] and d + 1 < best.get(v, 1 << 30):
                    best[v] = d + 1
                    heapq.heappush(heap, (d + 1, v))
    cases.append({"w": w, "h": h, "wall": "".join("#" if x else "." for x in wall), "sources": sources, "dist": dist})
print(json.dumps(cases))
