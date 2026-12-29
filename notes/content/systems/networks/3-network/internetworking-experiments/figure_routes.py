"""Writes the routes the figure draws: all that the 2014 table holds inside 145.0.0.0/8, with origin AS.

    python3 figure_routes.py ipasn_20140513.dat.gz > figure_routes.json      (after get_tables.sh)
"""
import gzip, json, sys

rows = [l.split() for l in gzip.open(sys.argv[1], "rt") if l.startswith("145.")]
print(json.dumps([f"{p} {asn}" for p, asn in rows], separators=(",", ":")))
