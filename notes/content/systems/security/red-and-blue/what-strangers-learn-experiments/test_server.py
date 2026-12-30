"""python3 test_server.py: the three versions agree on who may come in."""

import tempfile

import server

server.ROUNDS = 1000
with tempfile.TemporaryDirectory() as folder:
    server.open_store(folder, ["petrel"])
    for check in (server.first, server.second, server.third):
        assert check("petrel", "correct horse") == server.WELCOME
        for name, password in [("petrel", "wrong"), ("petrel", ""), ("quince", "correct horse"), ("", "")]:
            assert check(name, password) == server.REFUSED
print("ok")
