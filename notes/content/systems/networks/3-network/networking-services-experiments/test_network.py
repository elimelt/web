"""python3 test_network.py: the two routers, and what the note says of them."""
from network import FLOWS, ROUTERS, Network, play
from routers import CircuitRouter, DatagramRouter

d = DatagramRouter()
d.table = {"C": "R4"}
assert d.forward("R1", {"to": "C"}) == ("R4", {"to": "C"})
c = CircuitRouter()
c.table = {("R1", 12): ("R4", 5)}
assert c.forward("R1", {"label": 12}) == ("R4", {"label": 5})

start = play([])
assert all(start["datagrams"].values()) and all(start["circuits"].values())
assert sum(map(len, start["dg"].values())) == 16
assert sum(map(len, start["vc"].values())) == 9

off = play(["off R2"])
assert all(off["datagrams"].values())
assert off["circuits"] == {"AC": False, "BD": True, "AD": False}
# Which rows had to change?
assert [sum(off["dg"][r][h] != start["dg"][r][h] for h in "ABCD") for r in ("R1", "R3", "R4")] == [2, 0, 2]
assert all(off["vc"][r] == start["vc"][r] for r in ("R1", "R3", "R4"))

back = play(["off R2", "on R2"])
assert back["dg"] == start["dg"]
assert back["vc"]["R2"] == [] and back["circuits"] == off["circuits"]
assert all(play(["off R2", "on R2", "call"])["circuits"].values())
assert all(play(["off R2", "call"])["circuits"].values())

# No link carries one label twice.
net = Network()
for e in ["off R2", "call", "on R2", "off R3", "call", "on R3", "off R1", "on R1", "call"]:
    net.event(e)
    for r in ROUTERS:
        for n in {k[0] for k in net.vc[r].table}:
            assert len(net.labels_on(n, r)) == sum(f in net.path and {n, r} <= set(net.path[f]) for f in FLOWS)
print("ok")
