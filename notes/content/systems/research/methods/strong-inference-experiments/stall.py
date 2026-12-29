"""A client that sends a request in two halves, and a server that
answers when it has both. On one machine, each request stalls."""
import socket


def ask(conn, header, body):
    conn.sendall(header)  # 100 bytes
    conn.sendall(body)    # 100 bytes
    conn.recv(100)        # 10 bytes


def answer(conn, size=200, on_read=lambda conn: None):
    got = 0
    while True:
        on_read(conn)
        data = conn.recv(4096)
        if not data:
            return
        got += len(data)
        while got >= size:
            got -= size
            conn.sendall(b"r" * 10)


def pair():
    """A connected client and server socket on the loopback."""
    with socket.create_server(("127.0.0.1", 0)) as ls:
        client = socket.create_connection(ls.getsockname())
        server, _ = ls.accept()
    return client, server
