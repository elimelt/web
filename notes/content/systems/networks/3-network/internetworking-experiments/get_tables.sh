#!/bin/sh
# Fetches the two IPv4 prefix-to-origin-AS tables that pyasn ships as test data
# (github.com/hadiasghari/pyasn, data/), pinned to one commit, checks their
# SHA-256, and writes one prefix per line to table2014.txt and table2008.txt.
#   ipasn_20140513.dat.gz     converted from RouteViews rib.20140513.0600.bz2, 512,621 prefixes
#   ipasn_20080501_v12.dat.gz converted from RouteViews rib.20080501.0644.bz2, 270,849 prefixes
set -e
rev=4aa80e9a169713b45a7420f926ccca828a493e70
base=https://raw.githubusercontent.com/hadiasghari/pyasn/$rev/data
curl -sSfLO "$base/ipasn_20140513.dat.gz"
curl -sSfLO "$base/ipasn_20080501_v12.dat.gz"
sha256sum -c <<SUMS
b2584cef48ba507752f3f0312c8cd329ceadd7309ebb5452198fae702c8b6e3d  ipasn_20140513.dat.gz
d2f94b6306a00e44bc454dbc0af06825ae842573e66aea01ce66ff31f6ddfdb4  ipasn_20080501_v12.dat.gz
SUMS
zcat ipasn_20140513.dat.gz | grep -v '^;' | cut -f1 > table2014.txt
zcat ipasn_20080501_v12.dat.gz | grep -v '^;' | cut -f1 > table2008.txt
