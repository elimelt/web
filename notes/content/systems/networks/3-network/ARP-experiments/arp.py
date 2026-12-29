"""Ask one ARP question by hand. Linux, as root:
     python3 arp.py eth0 10.0.0.2 10.0.0.9"""
import socket
import struct
import sys

EVERYONE = b"\xff" * 6
REQUEST, REPLY = 1, 2


def frame(to, op, smac, sip, tmac, tip):
    ip = socket.inet_aton
    ethernet = to + smac + struct.pack("!H", 0x0806)
    return ethernet + struct.pack(
        "!HHBBH6s4s6s4s",
        1, 0x0800,       # Ethernet, IPv4
        6, 4,            # bytes in each address
        op,
        smac, ip(sip),   # who claims to speak
        tmac, ip(tip))   # who is meant


def ask(dev, my_ip, ip):
    s = socket.socket(socket.AF_PACKET, socket.SOCK_RAW,
                      socket.htons(0x0806))
    s.bind((dev, 0))
    s.settimeout(1)
    me = s.getsockname()[4]
    s.send(frame(EVERYONE, REQUEST, me, my_ip, bytes(6), ip))
    while True:
        got = s.recv(60)
        op, mac, sip = struct.unpack("!H6s4s", got[20:32])
        if op == REPLY and sip == socket.inet_aton(ip):
            return mac.hex(":")


if __name__ == "__main__":
    print(ask(*sys.argv[1:]))
