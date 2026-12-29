#!/usr/bin/env python3
"""What the text says about retrying_client.py, against servers/1.py and 5.py
behind tiny_rpc.py with the first replies lost: python3 test_retrying_client.py"""
import os
import socket
import tempfile
import threading

import retrying_client
import tiny_rpc
from break_servers import HERE, Disk


def pays(number, lost_replies, calls=1):
    """Ana's balance and what each charge() returned, None for a TimeoutError."""
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "disk.db")
        Disk(path)["ana"] = 100
        ids, sent = [], [0]
        ready = threading.Event()

        class Lossy(socket.socket):
            """The server's socket: drops its first replies."""

            def bind(self, address):
                super().bind(address)
                ready.set()

            def sendto(self, message, client):
                sent[0] += 1
                return len(message) if sent[0] <= lost_replies else super().sendto(message, client)

        def serve():
            space = {"disk": Disk(path)}
            exec(compile((HERE / "servers" / f"{number}.py").read_text(), "server", "exec"), space)

            def pay(id, who, amount):
                if id == "stop":
                    raise SystemExit
                ids.append(id)
                return space["pay"](id, who, amount)

            real, tiny_rpc.socket = tiny_rpc.socket, type("S", (), {"socket": Lossy, "SOCK_DGRAM": socket.SOCK_DGRAM})
            try:
                tiny_rpc.serve({"pay": pay})
            finally:
                tiny_rpc.socket = real

        server = threading.Thread(target=serve)
        server.start()
        ready.wait()
        tiny_rpc.socket = socket
        answers = []
        for _ in range(calls):
            try:
                answers.append(retrying_client.charge("ana", 30))
            except TimeoutError:
                answers.append(None)
        with socket.socket(type=socket.SOCK_DGRAM) as s:
            s.sendto(b'["pay", ["stop", "", 0]]', tiny_rpc.SERVER)
        server.join()
        return Disk(path)["ana"], answers, len(set(ids)), len(ids)


def main():
    assert pays(1, 0) == (70, [70], 1, 1)
    assert pays(1, 1) == (40, [40], 1, 2), "server 1 pays again on a retry"
    assert pays(5, 1) == (70, [70], 1, 2), "server 5 knows the id"
    assert pays(5, 3) == (70, [None], 1, 3), "paid, and the client can't tell"
    # Three lost replies, then the person presses Pay again: a new id.
    assert pays(5, 3, calls=2) == (40, [None, 40], 2, 4)
    print("charge() retries, gives up and pays twice when called twice, as the text says")


if __name__ == "__main__":
    main()
