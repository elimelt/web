"""Work out by hand what Yosys and nextpnr report for an adder bit and a counter.

1. The LUT contents (INIT) of a full adder's two outputs in a 4-input table.
2. The logic cells and the longest path of counter.v for an iCE40 HX8K, from the
   delays in nextpnr's timing data, compared with every counter run recorded in
   ../static-timing-analysis-experiments/results.jsonl (six widths, five seeds).

Usage: python3 counter.py > counter.txt      (no FPGA tools needed)
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))


def init(f):
    """INIT of f(i0, i1, i2, i3): bit n is f's value where the inputs spell n, i3 first."""
    return sum(f(n & 1, n >> 1 & 1, n >> 2 & 1, n >> 3 & 1) << n for n in range(16))


# The adder bit has a on i1, b on i2 and the carry on i3, as on the chip. i0 is held at 0.
def total(i0, a, b, c):
    return a ^ b ^ c


def carry(i0, a, b, c):
    return int(a + b + c > 1)


def parity(i0, a, b, c):
    return i0 ^ a ^ b ^ c


print("INIT of one adder bit")
print(f"  sum,   rows with i0 = 1 left at 0   {init(lambda i, *x: 0 if i else total(i, *x)):04X}")
print(f"  sum,   i0 ignored                   {init(total):04X}")
print(f"  parity of all four, Yosys's choice  {init(parity):04X}")
print(f"  carry, i0 ignored                   {init(carry):04X}")
assert all(init(parity) >> n & 1 == init(total) >> n & 1 for n in range(0, 16, 2))

# Worst-case delays in ps: icestorm/icefuzz/timings_hx8k.txt, the last value of
# each triple, cut to whole picoseconds; the setup time is from ice40/arch.cc.
CLK_TO_Q = 540
LOCAL_MUX = 329  # a wire outside to one of the tile's 32 local tracks
IN_MUX = 259  # a local track, or the carry from the cell below, to an input
I1_TO_CARRY = 259
CARRY_TO_CARRY = 126
NEXT_TILE = 196  # the carry's step from one tile of eight cells to the next
SETUP_I3 = 20 + 315  # through the table from i3, then into the flip-flop


def cells(w):
    # one a bit; one that feeds bit 0 into the chain; the constants 0 and 1
    return w + 3


def path(w):
    """c[0], into the chain, along bits 1 to w-2, to bit w-1. Bit 0 is off the chain."""
    logic = I1_TO_CARRY + (w - 2) * CARRY_TO_CARRY
    in_chain = w  # the feeding cell and bits 1 to w-1
    wires = LOCAL_MUX + IN_MUX + IN_MUX + (in_chain - 1) // 8 * NEXT_TILE
    return logic, wires, CLK_TO_Q + logic + wires + SETUP_I3


rows = [json.loads(line) for line in open(os.path.join(HERE, "../static-timing-analysis-experiments/results.jsonl"))]
print("\nCounter on an iCE40 HX8K, by hand and as reported")
print("   W  cells       carry ns    wires ns    path ns       MHz")
for w in (4, 8, 16, 32, 64, 128):
    logic, wires, all_ = path(w)
    runs = [r for r in rows if r["design"] == "counter" and r["W"] == w]
    assert len(runs) == 5
    for r in runs:
        assert r["lcs"] == cells(w)
        assert abs(r["by_type"]["logic"] - logic / 1000) < 0.0015, (w, r["by_type"], logic)
        assert abs(r["by_type"]["routing"] - wires / 1000) < 0.0015, (w, r["by_type"], wires)
        assert abs(r["path_ns"] - all_ / 1000) < 0.0015, (w, r["path_ns"], all_)
    r = runs[0]
    print(f"{w:>4}  {cells(w)} = {r['lcs']:<5} {logic/1000:>9.3f} {wires/1000:>11.3f} "
          f"{all_/1000:>7.3f} = {r['path_ns']:.3f}  {1e6/all_:.1f} = {r['fmax_route']:.1f}")
print("All 30 runs match in cells, and to 1.5 ps in each part of the path.")
