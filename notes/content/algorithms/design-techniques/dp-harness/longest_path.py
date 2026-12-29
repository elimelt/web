from graphlib import TopologicalSorter

def longest_path(n, edges):
    before = {v: [] for v in range(n)}
    for u, v in edges:
        before[v].append(u)
    opt = {}
    for v in TopologicalSorter(before).static_order():
        opt[v] = max((opt[u] + 1 for u in before[v]),
                     default=0)
    return max(opt.values(), default=0)
