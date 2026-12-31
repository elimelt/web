"""What a request for a connection gets back, in a network of its own.

    unshare --net python3 port_answers.py

The new network namespace has only a loopback device, so nothing here can
reach another machine. One port has a listener and one has none. The other
three have a listener too, behind a firewall that drops what arrives, refuses
it in the firewall's own way, or refuses it with a reset. A second socket
writes down each packet.
"""

import errno
import fcntl
import json
import re
import select
import socket
import struct
import subprocess
import time

FLAGS = {0x02: "SYN", 0x12: "SYN-ACK", 0x14: "RST-ACK", 0x04: "RST",
         0x10: "ACK", 0x11: "FIN-ACK"}
OPEN, SHUT, DROPPED, REJECTED, RESET = 7401, 7402, 7403, 7404, 7405


def loopback_up():
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        fcntl.ioctl(s, 0x8914, struct.pack("16sh14x", b"lo", 0x41))  # SIOCSIFFLAGS, up


def try_port(port, patience, tap):
    s = socket.socket()
    s.settimeout(patience)
    packets = []
    began, wall = time.perf_counter(), time.time()
    try:
        s.connect(("127.0.0.1", port))
        said = "connected"
    except TimeoutError:
        said = "nothing"
    except OSError as e:
        said = errno.errorcode[e.errno]
    took = time.perf_counter() - began
    s.close()
    while select.select([tap], [], [], 0.05)[0]:
        data, (_, _, kind, _, _) = tap.recvfrom(2000)
        if kind != socket.PACKET_OUTGOING:  # loopback shows each packet twice
            continue
        ip = data[14:]
        if ip[9] == 1:  # ICMP, with the start of the refused packet inside
            if port in struct.unpack_from("!HH", ip, 48):
                packets.append(["server", f"ICMP type {ip[20]} code {ip[21]}"])
            continue
        if ip[9] != 6:
            continue
        src, dst = struct.unpack_from("!HH", ip, 20)
        if port in (src, dst):
            packets.append([("client" if dst == port else "server"), FLAGS.get(ip[33], hex(ip[33]))])
    return {"port": port, "said": said, "seconds": round(took, 6), "packets": packets}


def main():
    devices = re.findall(r"^\s*(\w+):", open("/proc/net/dev").read(), re.M)
    assert devices == ["lo"], "run it under unshare --net"
    loopback_up()
    subprocess.run(["nft", f"add table ip ports; add chain ip ports in {{ type filter hook input priority 0; }};"
                           f" add rule ip ports in tcp dport {DROPPED} drop;"
                           f" add rule ip ports in tcp dport {REJECTED} reject;"
                           f" add rule ip ports in tcp dport {RESET} reject with tcp reset"], check=True)
    held = [socket.create_server(("127.0.0.1", p)) for p in (OPEN, DROPPED, REJECTED, RESET)]
    tap = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(3))
    tap.bind(("lo", 0))
    try_port(OPEN, 1, tap)  # the first one warms up
    for port in (OPEN, SHUT, DROPPED, REJECTED, RESET):
        print(json.dumps(try_port(port, 10, tap)))
    for s in held:
        s.close()


if __name__ == "__main__":
    main()
