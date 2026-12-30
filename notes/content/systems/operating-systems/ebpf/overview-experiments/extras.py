# Three endings lifetime.py can't show, and the size of the compiled program.
# ./sandbox.sh python3 extras.py
import ctypes, struct, subprocess
from lifetime import Loader, bpf, load, netlink_xdp

print("1. `ip link set lo xdpgeneric off` while a link holds the interface")
l = Loader("link", ["link"]); l.kill()
try: netlink_xdp(1, -1); print("   taken off")
except OSError as e: print("  ", e)
print("   and a second loader:", end=" ")
try: load("link")
except OSError as e: print(e)
l.end()

print("2. unmount the BPF file system that holds the pins")
l = Loader("link", ["link", "prog", "map"]); l.kill()
print("   loaded before:", l.loaded())
subprocess.run(["umount", "/sys/fs/bpf"], check=True)
print("   loaded after: ", l.loaded())
subprocess.run(["mount", "-t", "bpf", "bpf", "/sys/fs/bpf"], check=True)

print("3. what the five instructions became (code in /tmp/counter-jit.bin)")
fds = load("link")
code = ctypes.create_string_buffer(4096)
info = ctypes.create_string_buffer(232)
struct.pack_into("II", info, 16, 4096, 0)
struct.pack_into("Q", info, 24, ctypes.addressof(code))
bpf(15, "IIQ", fds["prog"], 232, ctypes.addressof(info))
n, x = struct.unpack_from("II", info, 16)
print(f"   {x} bytes of BPF, {n} bytes of x86-64")
open("/tmp/counter-jit.bin", "wb").write(code.raw[:n])
