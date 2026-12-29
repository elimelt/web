"""The LAN used by the experiments and by the figure in switching.mdx.

Bridge priorities set the bridge IDs, so S1 has the lowest ID. Path costs are
802.1D-1998 values: 4 for a 1 Gb/s link, 19 for 100 Mb/s (S2-S4).
"""

SWITCHES = {"S1": 4096, "S2": 8192, "S3": 12288, "S4": 16384}
LINKS = [("S1", "S2", 4), ("S1", "S3", 4), ("S2", "S3", 4), ("S3", "S4", 4), ("S2", "S4", 19)]
HOSTS = {"A": "S4", "B": "S2", "C": "S3"}
