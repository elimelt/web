"""A lease-based lock with and without fencing tokens, as real processes.

Processes: a lock server that grants leases with a time-to-live (TTL) and a
monotonically increasing token; a storage server holding one counter; and
several clients that each loop: acquire the lease, read the counter, work,
check that the lease is still valid, encode the write, send counter + 1 with
the token, release. A driver pauses a random client at random times with
SIGSTOP/SIGCONT, as a stop-the-world garbage collection or a VM migration
would. With --fenced 1 the storage server rejects any write whose token is
lower than the highest token it has accepted. With --fenced 2 reads carry the
token too and raise that highest token, so a write from a client whose lease
has been taken over is rejected even when the new holder has only read.

Usage:
  python3 fencing.py run --fenced 0 --pause-ttl 2 --seconds 20 --seed 1
  (--fenced 0: no check, 1: tokens checked on writes, 2: on reads and writes)
"""

import argparse
import asyncio
import json
import os
import random
import signal
import sys
import time


async def lock_server(ttl):
    token = 0
    holder = None  # (token, writer)
    queue = []

    def grant_next():
        nonlocal token, holder
        holder = None
        while queue and holder is None:
            w = queue.pop(0)
            if w.is_closing():
                continue
            token += 1
            holder = (token, w)
            w.write(f"GRANT {token}\n".encode())
            asyncio.get_running_loop().call_later(ttl, expire, token)

    def expire(tok):
        if holder and holder[0] == tok:
            grant_next()

    async def handle(rd, wr):
        while line := await rd.readline():
            cmd = line.split()
            if cmd[0] == b"ACQ":
                queue.append(wr)
                if holder is None:
                    grant_next()
            elif cmd[0] == b"REL" and holder and holder[0] == int(cmd[1]):
                grant_next()

    srv = await asyncio.start_server(handle, "127.0.0.1", 0)
    return srv


async def storage_server(fenced, stats):
    state = {"v": 0, "max_tok": 0}

    async def handle(rd, wr):
        while line := await rd.readline():
            cmd = line.split()
            if cmd[0] == b"READ":
                if fenced == 2:
                    state["max_tok"] = max(state["max_tok"], int(cmd[1]))
                wr.write(f"VAL {state['v']}\n".encode())
            elif cmd[0] == b"WRITE":
                v, tok = int(cmd[1]), int(cmd[2])
                stale = tok < state["max_tok"]
                if stale:
                    stats["stale_writes"] += 1
                if fenced and stale:
                    wr.write(b"REJECT\n")
                    continue
                state["v"] = v
                state["max_tok"] = max(state["max_tok"], tok)
                wr.write(b"OK\n")
            elif cmd[0] == b"FINAL":
                wr.write(f"{state['v']}\n".encode())

    return await asyncio.start_server(handle, "127.0.0.1", 0)


async def client(lock_port, store_port, ttl, work_s, encode_s, seconds):
    lr, lw = await asyncio.open_connection("127.0.0.1", lock_port)
    sr, sw = await asyncio.open_connection("127.0.0.1", store_port)
    acked = aborted = rejected = 0
    end = time.monotonic() + seconds
    margin = 0.2  # stop using the lease at 80% of its TTL by the local clock
    while time.monotonic() < end:
        lw.write(b"ACQ\n")
        tok = int((await lr.readline()).split()[1])
        deadline = time.monotonic() + ttl * (1 - margin)
        sw.write(f"READ {tok}\n".encode())
        v = int((await sr.readline()).split()[1])
        await asyncio.sleep(work_s)
        if time.monotonic() >= deadline:
            aborted += 1  # the careful client notices an expired lease
        else:
            await asyncio.sleep(encode_s)  # build and send the write
            sw.write(f"WRITE {v + 1} {tok}\n".encode())
            if (await sr.readline()).strip() == b"OK":
                acked += 1
            else:
                rejected += 1
        lw.write(f"REL {tok}\n".encode())
    print(json.dumps({"acked": acked, "aborted": aborted, "rejected": rejected}), flush=True)


async def run(a):
    stats = {"stale_writes": 0}
    ls = await lock_server(a.ttl_ms / 1000)
    ss = await storage_server(a.fenced, stats)
    lp, sp = ls.sockets[0].getsockname()[1], ss.sockets[0].getsockname()[1]
    procs = [await asyncio.create_subprocess_exec(
        sys.executable, os.path.abspath(__file__), "client", f"--lock-port={lp}", f"--store-port={sp}",
        f"--ttl-ms={a.ttl_ms}", f"--work-ms={a.work_ms}", f"--encode-ms={a.encode_ms}",
        f"--seconds={a.seconds}", stdout=asyncio.subprocess.PIPE) for _ in range(a.clients)]
    rng = random.Random(a.seed)
    pauses = 0

    async def pauser():
        nonlocal pauses
        await asyncio.sleep(0.5)
        while True:
            await asyncio.sleep(rng.expovariate(1 / (a.pause_every_ms / 1000)))
            p = rng.choice(procs)
            if p.returncode is not None:
                continue
            try:
                os.kill(p.pid, signal.SIGSTOP)
                await asyncio.sleep(a.pause_ttl * a.ttl_ms / 1000)
                os.kill(p.pid, signal.SIGCONT)
                pauses += 1
            except ProcessLookupError:
                pass

    pt = asyncio.create_task(pauser())
    outs = [json.loads(await p.stdout.readline()) for p in procs]
    pt.cancel()
    for p in procs:
        try:
            os.kill(p.pid, signal.SIGCONT)
        except ProcessLookupError:
            pass
        await p.wait()
    r, w = await asyncio.open_connection("127.0.0.1", sp)
    w.write(b"FINAL\n")
    final = int(await r.readline())
    acked = sum(o["acked"] for o in outs)
    return {
        "fenced": a.fenced, "pause_ttl": a.pause_ttl, "seed": a.seed, "ttl_ms": a.ttl_ms,
        "clients": a.clients, "seconds": a.seconds, "pauses": pauses,
        "acked": acked, "final": final, "lost": acked - final,
        "aborted": sum(o["aborted"] for o in outs), "rejected": sum(o["rejected"] for o in outs),
        "stale_writes_seen": stats["stale_writes"],
    }


def main():
    p = argparse.ArgumentParser()
    p.add_argument("cmd", choices=["run", "client"])
    p.add_argument("--fenced", type=int, default=0)
    p.add_argument("--ttl-ms", type=float, default=100)
    p.add_argument("--work-ms", type=float, default=10)
    p.add_argument("--encode-ms", type=float, default=5)
    p.add_argument("--pause-ttl", type=float, default=2.0, help="pause length in TTLs")
    p.add_argument("--pause-every-ms", type=float, default=500)
    p.add_argument("--clients", type=int, default=4)
    p.add_argument("--seconds", type=float, default=20)
    p.add_argument("--seed", type=int, default=1)
    p.add_argument("--lock-port", type=int)
    p.add_argument("--store-port", type=int)
    a = p.parse_args()
    if a.cmd == "client":
        asyncio.run(client(a.lock_port, a.store_port, a.ttl_ms / 1000, a.work_ms / 1000,
                           a.encode_ms / 1000, a.seconds))
    else:
        print(json.dumps(asyncio.run(run(a))))


if __name__ == "__main__":
    main()
