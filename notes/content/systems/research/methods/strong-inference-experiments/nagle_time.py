"""Time the six request patterns of nagle_counts.py. Run on a quiet machine:
   python3 nagle_time.py 500 5      (requests per run, runs per pattern)
Prints the median, the 5th and 95th percentile of one request, in microseconds."""
import socket, statistics, sys, threading, time

REQ = 200

def server(ls, quick, every):
    c, _ = ls.accept()
    got = 0
    while True:
        if quick:
            c.setsockopt(socket.IPPROTO_TCP, socket.TCP_QUICKACK, 1)
        d = c.recv(4096)
        if not d:
            return
        got += len(d)
        while got >= every:
            got -= every
            c.sendall(b'r' * 10)

def run(n, parts, nodelay=0, quick=0, each=0):
    ls = socket.socket()
    ls.bind(('127.0.0.1', 0))
    ls.listen(1)
    every = 100 if each else REQ
    threading.Thread(target=server, args=(ls, quick, every), daemon=True).start()
    c = socket.create_connection(ls.getsockname())
    c.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, nodelay)
    out = []
    for _ in range(n):
        t = time.perf_counter_ns()
        for p in parts:
            c.sendall(b'x' * p)
            if each:
                c.recv(100)
        if not each:
            c.recv(100)
        out.append((time.perf_counter_ns() - t) / 1000)
    c.close()
    ls.close()
    return out

CASES = [('as written: two writes', (100, 100), {}),
         ('one write', (200,), {}),
         ('client TCP_NODELAY', (100, 100), {'nodelay': 1}),
         ('server TCP_QUICKACK', (100, 100), {'quick': 1}),
         ('reply to each half', (100, 100), {'each': 1}),
         ('four writes', (50,) * 4, {})]

if __name__ == '__main__':
    n, runs = int(sys.argv[1]), int(sys.argv[2])
    for name, parts, kw in CASES:
        for r in range(runs):
            q = statistics.quantiles(run(n, parts, **kw), n=20)
            print(f'{name:26} run {r}  p50 {q[9]:9.0f}  p5 {q[0]:9.0f}  p95 {q[18]:9.0f}')
