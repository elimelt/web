"""traceroute.py, the listing in the note, run on the path in topo.py:

    unshare -nm --propagation private python3 test_traceroute.py
"""

import os
import subprocess
import sys

from topo import H1, H2, Topology, nspath, v4

HERE = os.path.dirname(os.path.abspath(__file__))


def trace(node, dst):
    # As nobody, to show that it needs no privileges.
    cmd = ["nsenter", f"--net={nspath(node)}", "setpriv", "--reuid", "65534", "--clear-groups",
           "--inh-caps=-all", "--bounding-set=-all", sys.executable, "-"]
    src = open(os.path.join(HERE, "traceroute.py")).read().replace("sys.argv[1]", repr(dst))
    return subprocess.run(cmd, input=src, check=True, capture_output=True, text=True).stdout.split("\n")[:-1]


t = Topology()
try:
    there = trace("h1", H2)
    back = trace("h2", H1)
    # Router 1 has no route to this one, and says so (type 3, code 0).
    nowhere = trace("h1", "10.0.99.1")
    t.black_hole_icmp("r2")
    quiet = trace("h1", H2)
finally:
    t.close()
print(there, back, nowhere, quiet, sep="\n")
assert there == [f"1 {v4('r1', 1)}", f"2 {v4('r2', 12)}", f"3 {v4('r3', 23)}", f"4 {H2}"]
assert back == [f"1 {v4('r3', 3)}", f"2 {v4('r2', 23)}", f"3 {v4('r1', 12)}", f"4 {H1}"]
assert nowhere == [there[0]]
assert quiet == [there[0], "2 *", *there[2:]]
print("ok")
