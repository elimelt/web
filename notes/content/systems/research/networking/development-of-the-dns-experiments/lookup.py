"""One getaddrinfo() call through glibc; run under strace by search_list.py."""
import socket
import sys

family = {"unspec": socket.AF_UNSPEC, "inet": socket.AF_INET}[sys.argv[2]]
try:
    socket.getaddrinfo(sys.argv[1], 80, family, socket.SOCK_STREAM)
    print("ok")
except socket.gaierror as e:
    print("gaierror", e.errno)
