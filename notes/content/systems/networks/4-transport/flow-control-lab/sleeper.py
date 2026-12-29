"""A connection whose receiver never reads, to look at with `ss -tino` while it runs."""

import socket,time
a=socket.socket(); a.setsockopt(socket.SOL_SOCKET,socket.SO_RCVBUF,16384); a.bind(("127.0.0.1",5001)); a.listen()
s=socket.create_connection(("127.0.0.1",5001)); c,_=a.accept(); s.setblocking(False)
try:
    while 1: s.send(b"x"*65536)
except BlockingIOError: pass
time.sleep(12)
