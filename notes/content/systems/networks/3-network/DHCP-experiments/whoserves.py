"""Asks one interface's network for an address and lists every offer.

    sudo python3 whoserves.py eth0
"""
import socket, struct, sys, time

HELLO = bytes([53, 1, 1,  # this is a Discover
               55, 3, 1, 3, 6,  # send mask, router, DNS
               255])

def discover(mac, xid):
    # Request, Ethernet, 6-byte address, "broadcast the reply"
    head = struct.pack("!4B4s2xH16x6s202x",
                       1, 1, 6, 0, xid, 0x8000, mac)
    return head + b"\x63\x82\x53\x63" + HELLO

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
    s.settimeout(3)
    s.sendto(discover(mac, xid), ("255.255.255.255", 67))
    try:
        while True:
            msg = s.recv(1500)
            opt = options(msg)
            if msg[4:8] != xid or opt.get(53) != b"\x02":
                continue
            server = socket.inet_ntoa(opt[54])
            address = socket.inet_ntoa(msg[16:20])
            lease = int.from_bytes(opt[51], "big")
            print(f"{server} offers {address} for {lease} s")
    except TimeoutError:
        pass

if __name__ == "__main__":
    main(sys.argv[1])
