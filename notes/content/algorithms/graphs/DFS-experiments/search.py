"""The searches printed in the note. check.py tests them."""


def search(graph):
    """The closing order, and the first cycle met."""
    state, path = {}, []
    order, cycle = [], []

    def visit(u):
        state[u] = "open"
        path.append(u)
        for v in graph[u]:
            if v not in state:
                visit(v)
            elif state[v] == "open" and not cycle:
                i = path.index(v)
                cycle.extend(path[i:] + [v])
        path.pop()
        state[u] = "closed"
        order.append(u)

    for u in graph:
        if u not in state:
            visit(u)
    return order, cycle


def dfs_iterative(graph, src, seen, f=print):
    stack = [src]
    while stack:
        u = stack.pop()
        if u in seen:
            continue
        seen.add(u)
        f(u)
        for v in graph[u]:
            stack.append(v)


def closing_order(graph):
    """The order of search(), without recursion."""
    seen, order = set(), []
    for root in graph:
        if root in seen:
            continue
        seen.add(root)
        stack = [(root, iter(graph[root]))]
        while stack:
            u, rest = stack[-1]
            for v in rest:
                if v not in seen:
                    seen.add(v)
                    stack.append((v, iter(graph[v])))
                    break
            else:
                stack.pop()
                order.append(u)
    return order


def components(graph):
    back = {u: [] for u in graph}
    for u in graph:
        for v in graph[u]:
            back[v].append(u)

    seen, parts = set(), []
    for u in reversed(closing_order(graph)):
        if u not in seen:
            part = []
            dfs_iterative(back, u, seen, part.append)
            parts.append(part)
    return parts


def components_once(graph):
    """Tarjan (1972): one search and a second stack."""
    index, low = {}, {}
    waiting, on_stack = [], set()
    parts = []

    def visit(u):
        index[u] = low[u] = len(index)
        waiting.append(u)
        on_stack.add(u)
        for v in graph[u]:
            if v not in index:
                visit(v)
                low[u] = min(low[u], low[v])
            elif v in on_stack:
                low[u] = min(low[u], index[v])
        if low[u] == index[u]:
            part = [waiting.pop()]
            while part[-1] != u:
                part.append(waiting.pop())
            on_stack.difference_update(part)
            parts.append(part)

    for u in graph:
        if u not in index:
            visit(u)
    return parts
