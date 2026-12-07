"""Round trip of `select 1` to the primary directly and through proxy.py, to
measure what the proxy adds to each round trip."""
import json, statistics, sys, time
import psycopg
import cluster as c
import exp

exp.fresh_cluster()
out = {}
for name, host in (("direct", c.SP), ("proxy", c.SX)):
    with psycopg.connect(f"host={host} port=5432 dbname=postgres user=postgres", autocommit=True) as conn:
        for _ in range(200):
            conn.execute("select 1")
        lat = []
        for _ in range(2000):
            t0 = time.perf_counter()
            conn.execute("select 1")
            lat.append((time.perf_counter() - t0) * 1000)
        lat.sort()
        out[name] = {"p50": lat[1000], "p99": lat[1980]}
c.teardown()
json.dump(out, open(sys.argv[1], "w"), indent=1)
print(out)
