import sys
from collections import Counter

counts = Counter()
with open(sys.argv[1]) as log:
    for line in log:
        counts[line.split()[6]] += 1
for key, n in counts.most_common(5):
    print(n, key)
