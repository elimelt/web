"""One server, one frozen second, 1,000 requests, two clocks.

python3 freeze.py  -> the p99 each clock reports (milliseconds)
"""

waited, late = [], []
free = 0  # server busy until then

for i in range(1000):
    due = 10 * i
    # One request at a time.
    sent = max(due, free)
    # Frozen from 4,000 to 5,000 ms.
    start = sent
    if 4000 <= sent < 5000:
        start = 5000
    free = start + 1
    waited.append(free - sent)
    late.append(free - due)


def p99(times):
    return sorted(times)[989]  # 990 of 1,000 are no slower


if __name__ == "__main__":
    print(p99(waited), p99(late))
    slow = [sum(t > 10 for t in x) for x in (waited, late)]
    print("slower than 10 ms:", *slow, " worst:", max(waited), max(late))
