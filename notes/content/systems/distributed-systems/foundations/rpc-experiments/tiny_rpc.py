import json
from socket import SOCK_DGRAM, socket

SERVER = ("127.0.0.1", 47311)


def remote(name):
    """A function that runs `name` on the server."""
    def call(*args):
        message = json.dumps([name, args]).encode()
        with socket(type=SOCK_DGRAM) as s:
            s.settimeout(0.2)
            s.sendto(message, SERVER)
            reply, _ = s.recvfrom(65535)
        return json.loads(reply)
    return call


def serve(procedures):
    s = socket(type=SOCK_DGRAM)
    s.bind(SERVER)
    while True:
        message, client = s.recvfrom(65535)
        name, args = json.loads(message)
        result = procedures[name](*args)
        reply = json.dumps(result).encode()
        s.sendto(reply, client)
