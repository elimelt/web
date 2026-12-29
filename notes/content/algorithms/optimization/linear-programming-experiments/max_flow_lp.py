"""Max flow as a linear program, and the cut read off its prices."""
from scipy.optimize import linprog

# (from, to, capacity)
pipes = [("s", "a", 10), ("s", "b", 5), ("a", "b", 4),
         ("a", "c", 3), ("b", "d", 6), ("c", "t", 9),
         ("d", "c", 5), ("d", "t", 8)]

# one row per inner junction: flow out - flow in = 0
balance = [[(u == v) - (w == v) for u, w, _ in pipes]
           for v in "abcd"]
# linprog minimizes, so negate what we want to maximize
leaves_s = [-(u == "s") for u, _, _ in pipes]

lp = linprog(leaves_s, A_eq=balance, b_eq=[0] * 4,
             bounds=[(0, cap) for _, _, cap in pipes])

print(f"flow {-lp.fun:g}")
for (u, w, cap), x, m in zip(pipes, lp.x, lp.upper.marginals):
    print(f"{u}->{w}  {x:g} of {cap}  price {abs(m):g}")
