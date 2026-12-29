"""Runs whoserves.py on a link with two networkd servers; prints its output.

    sudo python3 whoserves_test.py
"""
import subprocess
import time

import lab

tag, procs = "w", []
try:
    lab.sh(f"ip netns add dhcp-{tag}-lan")
    lab.sh(f"ip -n dhcp-{tag}-lan link add br0 type bridge forward_delay 0")
    lab.sh(f"ip -n dhcp-{tag}-lan link set br0 up")
    for port, name in enumerate(("one", "two", "pc"), 1):
        lab.host(tag, name, port, f"02:00:00:00:01:0{port}")
    procs = [lab.networkd(f"dhcp-{tag}-one", lab.server_config("192.168.1.1", 86400), "/tmp/dhcp/w1.log"),
             lab.networkd(f"dhcp-{tag}-two", lab.server_config("192.168.1.2", 3600, router="192.168.1.2"), "/tmp/dhcp/w2.log")]
    time.sleep(4)
    out = lab.sh(f"ip netns exec dhcp-{tag}-pc python3 {lab.HERE}/whoserves.py eth0")
    print(out, end="")
    lines = out.splitlines()
    offers = sorted(zip(lines[::2], lines[1::2]))
    assert len(offers) == 2, out
    for (offer, gives), me, lease in zip(offers, ("192.168.1.1", "192.168.1.2"), (86400, 3600)):
        assert offer.startswith(f"{me} offers 192.168.1.") and offer.endswith(f"for {lease} s"), out
        assert gives == f"    router {me}, DNS {me}", out
finally:
    for p in procs:
        p.terminate()
    time.sleep(0.5)
    for name in ("one", "two", "pc", "lan"):
        lab.sh(f"ip netns del dhcp-{tag}-{name}", check=False)
