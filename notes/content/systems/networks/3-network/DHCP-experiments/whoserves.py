"""Asks one interface's network for an address and lists every offer.

    sudo python3 whoserves.py eth0
"""
import socket, struct, sys, time

HELLO = bytes([
    # this is a Discover
    53, 1, 1,
    # send mask, router, DNS
    55, 3, 1, 3, 6,
    255])

def discover(mac, xid):
    # 1, 1, 6: a client, Ethernet,
    # 6-byte address
    # 1: it has been trying for one second
    # 0x8000: please broadcast the answers
    head = struct.pack(
        "!4B4s2H16x6s202x",
        1, 1, 6, 0, xid, 1, 0x8000, mac)
    magic = b"\x63\x82\x53\x63"
    return head + magic + HELLO

def options(msg):
    at, found = 240, {}
    while at < len(msg) and msg[at] != 255:
        if msg[at] == 0:  # padding
            at += 1
            continue
        size = msg[at + 1]
        found[msg[at]] = msg[at + 2 : at + 2 + size]
        at += 2 + size
    return found

def first(opt, code):
    """The first address in an option that lists some."""
    return socket.inet_ntoa(opt[code][:4]) if code in opt else "none"

def main(dev):
    with open(f"/sys/class/net/{dev}/address") as f:
        mac = bytes.fromhex(f.read().replace(":", ""))
    xid = time.time_ns().to_bytes(8, "big")[-4:]
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    for option, value in ((socket.SO_REUSEADDR, 1),
                          (socket.SO_BROADCAST, 1),
                          (socket.SO_BINDTODEVICE, dev.encode())):
        s.setsockopt(socket.SOL_SOCKET, option, value)
    s.bind(("", 68))
    s.sendto(discover(mac, xid), ("255.255.255.255", 67))
    end = time.monotonic() + 3
    try:
        while (left := end - time.monotonic()) > 0:
            s.settimeout(left)
            msg = s.recv(1500)
            opt = options(msg)
            if msg[4:8] != xid or opt.get(53) != b"\x02":
                continue
            server = socket.inet_ntoa(opt[54])
            address = socket.inet_ntoa(msg[16:20])
            lease = int.from_bytes(opt[51], "big")
            print(f"{server} offers {address} for {lease} s")
            print(f"    router {first(opt, 3)}, DNS {first(opt, 6)}")
    except TimeoutError:
        pass

if __name__ == "__main__":
    main(sys.argv[1])
