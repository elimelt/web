# flushes.py FILE: does fdatasync reach the disk?
import mmap, os, sys, time

n, block = 1000, mmap.mmap(-1, 4096)
fd = os.open(sys.argv[1], os.O_RDWR | os.O_CREAT, 0o600)
os.write(fd, bytes(4096 * n))
os.fsync(fd)
fd = os.open(sys.argv[1], os.O_RDWR | os.O_DIRECT)

dev = os.fstat(fd).st_dev
disk = os.path.realpath(
    f"/sys/dev/block/{os.major(dev)}:{os.minor(dev)}")
if os.path.exists(disk + "/partition"):
    disk = os.path.dirname(disk)

def flushes():
    # the 16th number is the flushes done
    return int(open(disk + "/stat").read().split()[15])

before, spent = flushes(), 0
for i in range(n):
    os.pwrite(fd, block, 4096 * i)
    start = time.perf_counter()
    os.fdatasync(fd)
    spent += time.perf_counter() - start
print(f"{(flushes() - before) / n:.2f} flushes a call,",
      f"{spent / n * 1e6:.0f} us")
