"""Runs inventory.py in a network of its own with four made-up services:

    unshare --net python3 inventory_demo.py
"""

import socket
import subprocess
import sys
import tempfile

from port_answers import loopback_up

loopback_up()
held = [socket.create_server(("", 443)), socket.create_server(("127.0.0.1", 5432)),
        socket.create_server(("", 9100)), socket.socket(type=socket.SOCK_DGRAM)]
held[-1].bind(("", 161))
with tempfile.NamedTemporaryFile("w", suffix=".txt") as f:
    f.write("tcp *:443 the shop\ntcp 127.0.0.1:5432 its database\n")
    f.flush()
    out = subprocess.run([sys.executable, "inventory.py", f.name], capture_output=True, text=True, check=True)
print(out.stdout, end="")
