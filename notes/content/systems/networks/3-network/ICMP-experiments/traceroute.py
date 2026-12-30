import socket
import sys
from select import POLLERR, poll

UDP = socket.SOCK_DGRAM
IP = socket.IPPROTO_IP
IP_RECVERR = 11  # from linux/in.h

def probe(dst, ttl, port, wait=1):
    s = socket.socket(type=UDP)
    s.setsockopt(IP, socket.IP_TTL, ttl)
    s.setsockopt(IP, IP_RECVERR, 1)
    s.sendto(bytes(32), (dst, port))
    ready = poll()
    ready.register(s, POLLERR)
    if not ready.poll(wait * 1000):
        return None, None
    _, info, _, _ = s.recvmsg(
        0, 512, socket.MSG_ERRQUEUE)
    err = info[0][2]
    # who answered, and the message's type
    who = socket.inet_ntoa(err[20:24])
    return who, err[5]

def traceroute(dst, port=33434):
    for ttl in range(1, 31):
        who, kind = probe(dst, ttl, port)
        print(ttl, who or "*")
        if kind == 3:  # unreachable
            break
        port += 1

if __name__ == "__main__":
    traceroute(sys.argv[1])
