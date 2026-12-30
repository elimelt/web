#!/bin/sh
# sandbox.sh CMD...: runs CMD as root in its own network and mount namespace,
# with lo up and an empty BPF file system at /sys/fs/bpf. Nothing outlives it.
exec unshare -mn sh -c '
  mount -t bpf bpf /sys/fs/bpf &&
  python3 -c "
import fcntl, socket, struct
s = socket.socket()
fcntl.ioctl(s, 0x8914, struct.pack(\"16sH22x\", b\"lo\", 0x49))" &&
  exec "$@"' sh "$@"
