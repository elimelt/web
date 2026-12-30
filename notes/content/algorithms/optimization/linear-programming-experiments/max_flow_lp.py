"""Max flow as a linear program."""
from scipy.optimize import linprog

# from, to, capacity
pipes = [
    ("s", "a", 10), ("s", "b", 5),
    ("a", "b", 4), ("a", "c", 3),
    ("b", "d", 6), ("c", "t", 9),
    ("d", "c", 5), ("d", "t", 8),
]
room = [(0, cap) for *_, cap in pipes]

# at each inner junction, out - in = 0
balance = [[(u == v) - (w == v)
            for u, w, _ in pipes]
           for v in "abcd"]
# negated, because linprog minimizes
leaves_s = [-(u == "s")
            for u, *_ in pipes]

lp = linprog(leaves_s, bounds=room,
             A_eq=balance, b_eq=[0] * 4)
prices = abs(lp.upper.marginals)

print(f"flow {-lp.fun:g}")
rows = zip(pipes, lp.x, prices)
for (u, w, cap), x, price in rows:
    print(f"{u}->{w}  {x:g} of {cap}"
          f"  price {price:g}")
