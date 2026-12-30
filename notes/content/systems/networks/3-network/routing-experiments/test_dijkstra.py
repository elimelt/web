"""python3 test_dijkstra.py: dijkstra.py against Bellman-Ford and against
every simple path, on random maps; next hops checked link by link."""
import random
from dijkstra import routes


def bellman_ford(links, me):
    cost = {me: 0}
    for _ in links:
        for a in links:
            for b, c in links[a].items():
                if a in cost and cost[a] + c < cost.get(b, float("inf")):
                    cost[b] = cost[a] + c
    return cost


def every_path(links, at, seen):
    yield at, 0
    for b, c in links[at].items():
        if b not in seen:
            for end, rest in every_path(links, b, seen | {b}):
                yield end, c + rest


def random_map(rnd, n):
    links = {i: {} for i in range(n)}
    for a in range(n):
        for b in range(a):
            if rnd.random() < 0.35:
                # 0 and ties on purpose
                links[a][b] = links[b][a] = rnd.choice([0, 1, 1, 2, 3, 5, 8])
    return links


def main():
    rnd = random.Random(1)
    for trial in range(3000):
        links = random_map(rnd, rnd.randint(1, 30 if trial % 3 else 7))
        got = routes(links, 0)
        assert {r: c for r, (c, _) in got.items()} == bellman_ford(links, 0)
        if len(links) <= 7:
            best = {}
            for end, c in every_path(links, 0, {0}):
                best[end] = min(c, best.get(end, c))
            assert {r: c for r, (c, _) in got.items()} == best
        for r, (c, hop) in got.items():
            if r == 0:
                assert (c, hop) == (0, None)
            else:
                assert c == links[0][hop] + routes(links, hop)[r][0]
    print("ok: 3000 random maps")


if __name__ == "__main__":
    main()
