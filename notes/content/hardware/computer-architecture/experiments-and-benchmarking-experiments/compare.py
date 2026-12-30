"""Time two programs against each other and print the record with the result.

    python3 compare.py ./old ./new > result.txt

Linux, standard library only. Each program should use one thread and run for
a few tenths of a second or more, because starting it is timed too. A ratio
above 1 means that the second program was faster.
"""
import hashlib, os, platform, random, re
import subprocess, sys, time

A, B = (os.path.abspath(p) for p in sys.argv[1:3])
seed = time.time_ns()


def digest(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def cpu_model():
    with open("/proc/cpuinfo") as f:
        found = re.search(r"model name\s*: (.*)", f.read())
    return found[1] if found else "not found"


def seconds(path):
    start = time.perf_counter()
    subprocess.run([path], check=True, stdout=subprocess.DEVNULL)
    return time.perf_counter() - start


# Everything started from here on stays on this core.
core = min(os.sched_getaffinity(0))
os.sched_setaffinity(0, {core})
print("began", time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
print("cpu", cpu_model(), "core", core)
print("kernel", platform.release())
print("A", A, digest(A))
print("B", B, digest(B))
print("load", *os.getloadavg(), "seed", seed)

# One run of each that doesn't count.
seconds(A), seconds(B)
coin = random.Random(seed)
for block in range(10):
    order = coin.choice(["ABBA", "BAAB"])
    took = [seconds(A if v == "A" else B) for v in order]
    a = sum(t for t, v in zip(took, order) if v == "A")
    b = sum(t for t, v in zip(took, order) if v == "B")
    print(order, *(f"{t:.4f}" for t in took), f"{a / b:.3f}")
print("load", *os.getloadavg())
