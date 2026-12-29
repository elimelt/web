import socket
import sys
from select import POLLERR, poll

IP_RECVERR = 11  # from linux/in.h

def probe(dst, ttl, port, wait=1):
    s = socket.socket(type=socket.SOCK_DGRAM)
    s.setsockopt(socket.IPPROTO_IP, socket.IP_TTL, ttl)
    s.setsockopt(socket.IPPROTO_IP, IP_RECVERR, 1)
    s.sendto(bytes(32), (dst, port))
    ready = poll()
    ready.register(s, POLLERR)
    if not ready.poll(wait * 1000):
        return None
    _, info, _, _ = s.recvmsg(0, 512, socket.MSG_ERRQUEUE)
    err = info[0][2]
    return socket.inet_ntoa(err[20:24]), err[5], err[6]

def traceroute(dst, port=33434):
    for ttl in range(1, 31):
        answer = probe(dst, ttl, port + ttl - 1)
        print(ttl, answer[0] if answer else "*")
        if answer and answer[1:] == (3, 3):
            break

if __name__ == "__main__":
    traceroute(sys.argv[1])
