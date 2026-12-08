"""Load a prefix list into a Linux FIB and print the kernel's LC-trie statistics.

Run in a fresh network namespace so nothing touches the host's routes:
    unshare -n ../venv/bin/python kernel_fib.py table2014.txt > raw/fib_triestat-2014.txt
Every prefix becomes a blackhole route in the main table (a blackhole route
needs no interface, and fib_trie stores it like any other route). The script
prints /proc/net/fib_triestat for the namespace after loading.
"""
import sys, time
from pyroute2 import IPRoute

path = sys.argv[1]
prefixes = [l.split()[0] for l in open(path) if l.strip() and not l.startswith(";")]
ipr = IPRoute()
t0 = time.time()
for p in prefixes:
    ipr.route("add", dst=p, type="blackhole")
t1 = time.time()
print(f"# loaded {len(prefixes)} routes from {path} in {t1 - t0:.1f} s")
print(open("/proc/net/fib_triestat").read())
