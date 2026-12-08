"""Bit-parallel simulator for a Yosys gate-level JSON netlist.

The netlist must contain only Yosys internal gate cells ($_AND_, $_MUX_, ...)
and $_DFF_P_ flip-flops with a single clock. Every net holds a numpy bool
array, one lane per test vector, so thousands of input pairs simulate at once.
"""
import json
import numpy as np

GATES = {
    "$_NOT_": lambda p: ~p["A"],
    "$_BUF_": lambda p: p["A"],
    "$_AND_": lambda p: p["A"] & p["B"],
    "$_NAND_": lambda p: ~(p["A"] & p["B"]),
    "$_OR_": lambda p: p["A"] | p["B"],
    "$_NOR_": lambda p: ~(p["A"] | p["B"]),
    "$_XOR_": lambda p: p["A"] ^ p["B"],
    "$_XNOR_": lambda p: ~(p["A"] ^ p["B"]),
    "$_ANDNOT_": lambda p: p["A"] & ~p["B"],
    "$_ORNOT_": lambda p: p["A"] | ~p["B"],
    "$_MUX_": lambda p: np.where(p["S"], p["B"], p["A"]),
}


class Netlist:
    def __init__(self, path, top):
        mod = json.load(open(path))["modules"][top]
        self.ports = {n: p["bits"] for n, p in mod["ports"].items()}
        self.names = {n: v["bits"] for n, v in mod["netnames"].items()}
        self.gates, self.dffs = [], []
        for c in mod["cells"].values():
            t = c["type"]
            if t == "$scopeinfo":
                continue
            conn = {k: v[0] for k, v in c["connections"].items()}
            if t == "$_DFF_P_":
                self.dffs.append((conn["D"], conn["Q"]))
            elif t in GATES:
                out = conn.pop("Y")
                self.gates.append((t, conn, out))
            else:
                raise ValueError("unsupported cell " + t)
        self._order()

    def _order(self):
        # topological order of combinational gates
        driven = {g[2]: i for i, g in enumerate(self.gates)}
        seen, order = set(), []

        def visit(i):
            if i in seen:
                return
            seen.add(i)
            for b in self.gates[i][1].values():
                if b in driven:
                    visit(driven[b])
            order.append(i)

        import sys
        sys.setrecursionlimit(100000)
        for i in range(len(self.gates)):
            visit(i)
        self.gates = [self.gates[i] for i in order]

    def reset_state(self, lanes):
        self.lanes = lanes
        self.q = {q: np.zeros(lanes, bool) for _, q in self.dffs}

    def _bit(self, nets, b):
        if b == "0":
            return np.zeros(self.lanes, bool)
        if b == "1":
            return np.ones(self.lanes, bool)
        if b == "x":
            return np.zeros(self.lanes, bool)
        return nets[b]

    def eval(self, inputs):
        """inputs: name -> int array (lanes). Returns the net dict for this cycle."""
        nets = dict(self.q)
        for name, val in inputs.items():
            val = np.broadcast_to(np.asarray(val, dtype=np.int64), (self.lanes,))
            for i, b in enumerate(self.ports[name]):
                nets[b] = ((val >> i) & 1).astype(bool)
        for t, conn, out in self.gates:
            nets[out] = GATES[t]({k: self._bit(nets, b) for k, b in conn.items()})
        return nets

    def clock(self, nets):
        self.q = {q: self._bit(nets, d).copy() for d, q in self.dffs}

    def value(self, nets, name):
        bits = self.names[name]
        v = np.zeros(self.lanes, np.int64)
        for i, b in enumerate(bits):
            v |= self._bit(nets, b).astype(np.int64) << i
        return v
