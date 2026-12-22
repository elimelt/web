# Independent reference for the four-state net figure. The tables are typed
# in from IEEE 1800-2017: Table 6-2 (wire and tri nets) for the shared net,
# and Tables 28-3 and 28-4 (gate primitives and, or) plus not, where z on an
# input reads as x. Writes every combination of the two drivers (0, 1, z)
# and the inputs B, C, D (0, 1, x, z) with the values of N, AB, CD, O and F.
#   python3 -I four-state-net.gen.py > four-state-net.fixture.json
import itertools, json

V = "01xz"
WIRE = {  # rows: first driver, columns: second driver, order 0 1 x z
    "0": "0xx0",
    "1": "x1x1",
    "x": "xxxx",
    "z": "01xz",
}
AND = {
    "0": "0000",
    "1": "01xx",
    "x": "0xxx",
    "z": "0xxx",
}
OR = {
    "0": "01xx",
    "1": "1111",
    "x": "x1xx",
    "z": "x1xx",
}
NOT = {"0": "1", "1": "0", "x": "x", "z": "x"}

def look(t, a, b):
    return t[a][V.index(b)]

rows = []
for d1, d2, b, c, d in itertools.product("01z", "01z", V, V, V):
    n = look(WIRE, d1, d2)
    ab = look(AND, n, b)
    cd = look(AND, c, d)
    o = look(OR, ab, cd)
    rows.append({"in": d1 + d2 + b + c + d, "out": n + ab + cd + o + NOT[o]})
print(json.dumps(rows))
