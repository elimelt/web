"""A MapReduce-style master and worker processes on loopback TCP.

Each worker is a separate OS process with one task slot. A task is N units of
real work (one unit = SHA-256 over a 32 KiB buffer). A worker runs under a CPU
quota enforced in user space the way cgroup cpu.max throttles a container: in
each 10 ms period it computes until it has used `quota` of the period in CPU
time, then sleeps. A slow or contended machine is a worker whose quota is cut.
Workers report progress (units done) every two periods; the master knows each
task's size (its input) and nothing about worker speed.

Scenarios (the master is told none of this):
  slow-node  one worker, chosen per run, has a quarter of the normal quota.
  noisy      every worker has contention episodes: exponential gaps and
             lengths (mean one nominal task, about 0.15 s), 8% of the time in
             an episode, quota x0.2.
  skew       4 of the tasks have 4x the input; every worker is normal.

Modes:
  single  one job of --tasks tasks; job completion time and extra work.
  stream  Poisson job arrivals at --load of nominal capacity, FIFO across
          jobs, a job's backups ahead of later jobs' pending tasks (Hadoop's
          FIFO scheduler order); job response times.

Run from notes/ (timing runs under the shared bench lock, on cores 2-3):
  flock /tmp/claude-0/locks/bench.lock taskset -c 2,3 \
    content/systems/scheduling/4-cluster-and-datacenter/straggler-lab/run_all.sh
which writes single.jsonl and stream.jsonl beside this file; summarize.py
prints the note's tables from them.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import multiprocessing as mp
import os
import random
import selectors
import socket
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from policy import POLICIES, Attempt, Job, Speculator, Task  # noqa: E402

PERIOD = 0.010
QUOTA = 0.12
UNITS = 1000
SCENARIOS = ("slow-node", "noisy", "skew")


# ---------------------------------------------------------------- worker
def worker_main(port: int, wid: int) -> None:
    buf = os.urandom(32768)
    s = socket.create_connection(("127.0.0.1", port))
    s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    inbox = b""
    factor = 1.0
    episodes: list[list[float]] = []

    def send(msg):
        s.sendall((json.dumps(msg) + "\n").encode())

    def poll(block: bool):
        """Next message, or None if none is waiting and block is False."""
        nonlocal inbox
        while b"\n" not in inbox:
            s.setblocking(block)
            try:
                data = s.recv(65536)
            except BlockingIOError:
                return None
            finally:
                s.setblocking(True)
            if not data:
                raise SystemExit
            inbox += data
        ln, inbox = inbox.split(b"\n", 1)
        return json.loads(ln)

    def factor_at(t):
        for a, b in episodes:
            if a <= t < b:
                return factor * 0.2
        return factor

    send({"op": "hello", "w": wid})
    while True:
        msg = poll(True)
        op = msg["op"]
        if op == "quit":
            return
        if op == "cfg":
            factor = msg["factor"]
            episodes = msg["episodes"]
            continue
        if op != "run":
            continue  # a kill for an attempt that already finished
        att, units = msg["att"], msg["units"]
        done = 0
        killed = False
        periods = 0
        while done < units:
            p0 = time.monotonic()
            budget = QUOTA * factor_at(p0) * PERIOD
            c0 = time.thread_time()
            while done < units and time.thread_time() - c0 < budget:
                hashlib.sha256(buf).digest()
                done += 1
            periods += 1
            while (m := poll(False)) is not None:
                if m["op"] == "kill" and m["att"] == att:
                    killed = True
                elif m["op"] == "quit":
                    return
            if killed or done >= units:
                break
            if periods % 2 == 0:
                send({"op": "prog", "att": att, "done": done})
            rest = p0 + PERIOD - time.monotonic()
            if rest > 0:
                time.sleep(rest)
        send({"op": "killed" if killed else "done", "att": att, "done": done})


# ---------------------------------------------------------------- master
class Master:
    def __init__(self, n_workers: int):
        self.n = n_workers
        self.lsock = socket.socket()
        self.lsock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self.lsock.bind(("127.0.0.1", 0))
        self.lsock.listen(64)
        port = self.lsock.getsockname()[1]
        ctx = mp.get_context("fork")
        self.procs = [ctx.Process(target=worker_main, args=(port, w), daemon=True) for w in range(n_workers)]
        for p in self.procs:
            p.start()
        self.conns: dict[int, socket.socket] = {}
        self.bufs: dict[int, bytes] = {}
        while len(self.conns) < n_workers:
            c, _ = self.lsock.accept()
            c.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            line = b""
            while not line.endswith(b"\n"):
                line += c.recv(1)
            w = json.loads(line)["w"]
            self.conns[w] = c
            self.bufs[w] = b""
        self.sel = selectors.DefaultSelector()
        for w, c in self.conns.items():
            c.setblocking(False)
            self.sel.register(c, selectors.EVENT_READ, w)

    def send(self, w, msg):
        c = self.conns[w]
        data = (json.dumps(msg) + "\n").encode()
        c.setblocking(True)
        c.sendall(data)
        c.setblocking(False)

    def close(self):
        for w in self.conns:
            try:
                self.send(w, {"op": "quit"})
            except OSError:
                pass
        for p in self.procs:
            p.join(timeout=2)

    def configure(self, scenario: str, rng: random.Random, horizon: float, ep_len: float):
        now = time.monotonic()
        slow = rng.randrange(self.n) if scenario == "slow-node" else -1
        for w in range(self.n):
            eps = []
            if scenario == "noisy":
                # Alternating renewal process: episodes with mean ep_len and gaps
                # with mean ep_len * 0.92 / 0.08, so 8% of time is in an episode.
                t = now + rng.expovariate(0.08 / (ep_len * 0.92))
                while t < now + horizon:
                    d = rng.expovariate(1 / ep_len)
                    eps.append([t, t + d])
                    t += d + rng.expovariate(0.08 / (ep_len * 0.92))
            self.send(w, {"op": "cfg", "factor": 0.25 if w == slow else 1.0, "episodes": eps})
        return slow

    def run(self, policy: str, jobs: list[Job]) -> dict:
        """Runs jobs (arrival times relative to now) to completion."""
        spec = Speculator(policy, self.n)
        t0 = time.monotonic()
        for j in jobs:
            j.arrival += t0
        busy: dict[int, Attempt | None] = {w: None for w in range(self.n)}
        task_job = {id(t): j for j in jobs for t in j.tasks}
        atts: dict[int, Attempt] = {}
        next_att = 0
        units_run = 0
        killed_units = 0
        remaining = sum(len(j.tasks) for j in jobs)
        cpu0 = time.process_time()
        while remaining:
            now = time.monotonic()
            consider = True
            # Hand out free slots: FIFO over arrived jobs; pending, then backups.
            for w in range(self.n):
                if busy[w] is not None:
                    continue
                for j in jobs:
                    if j.arrival > now or j.finished is not None:
                        continue
                    task, is_spec = None, False
                    if j.pending:
                        task = j.pending.pop(0)
                    elif consider:
                        task = spec.pick(j, w, now)
                        is_spec = task is not None
                    if task is None:
                        continue
                    a = Attempt(task, w, now, is_spec, report_t=now)
                    a.aid = next_att
                    if task.first_start is None:
                        task.first_start = now
                    task.attempts.append(a)
                    spec.record(a)
                    atts[next_att] = a
                    busy[w] = a
                    self.send(w, {"op": "run", "att": next_att, "units": task.units})
                    next_att += 1
                    break
            for key, _ in self.sel.select(timeout=0.004):
                w = key.data
                try:
                    data = key.fileobj.recv(65536)
                except BlockingIOError:
                    continue
                self.bufs[w] += data
                while b"\n" in self.bufs[w]:
                    ln, self.bufs[w] = self.bufs[w].split(b"\n", 1)
                    m = json.loads(ln)
                    a = atts[m["att"]]
                    t = time.monotonic()
                    a.done, a.report_t = m["done"], t
                    if m["op"] == "prog":
                        continue
                    busy[w] = None
                    if a.end is None:
                        a.end = t
                    units_run += m["done"]
                    task = a.task
                    if m["op"] == "killed" or task.finished is not None:
                        killed_units += m["done"]
                        continue
                    a.won = True
                    task.finished = t
                    for other in task.alive():
                        other.end = t
                        self.send(other.worker, {"op": "kill", "att": other.aid})
                    remaining -= 1
                    j = task_job[id(task)]
                    if all(x.finished is not None for x in j.tasks):
                        j.finished = t
        master_cpu = time.process_time() - cpu0
        # Drain attempts still being killed so the next run starts clean.
        while any(v is not None for v in busy.values()):
            for key, _ in self.sel.select(timeout=0.05):
                w = key.data
                self.bufs[w] += key.fileobj.recv(65536)
                while b"\n" in self.bufs[w]:
                    ln, self.bufs[w] = self.bufs[w].split(b"\n", 1)
                    m = json.loads(ln)
                    if m["op"] in ("done", "killed"):
                        busy[w] = None
                        units_run += m["done"]
                        killed_units += m["done"]
        need = sum(t.units for j in jobs for t in j.tasks)
        all_atts = [a for j in jobs for t in j.tasks for a in t.attempts]
        specs = [a for a in all_atts if a.spec]
        return {
            "policy": policy,
            "jct": [j.finished - j.arrival for j in jobs],
            "extra_work": (units_run - need) / need,
            "backups": len(specs),
            "backups_won": sum(1 for a in specs if a.won),
            "master_cpu_s": master_cpu,
        }


def make_tasks(rng: random.Random, n: int, scenario: str) -> list[Task]:
    sizes = [round(UNITS * rng.uniform(0.9, 1.1)) for _ in range(n)]
    if scenario == "skew":
        for i in rng.sample(range(n), max(1, n // 12)):
            sizes[i] *= 4
    return [Task(i, s) for i, s in enumerate(sizes)]


def unit_cpu_seconds() -> float:
    buf = os.urandom(32768)
    t = time.thread_time()
    for _ in range(3000):
        hashlib.sha256(buf).digest()
    return (time.thread_time() - t) / 3000


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["single", "stream"])
    ap.add_argument("--workers", type=int, default=12)
    ap.add_argument("--tasks", type=int, default=48)
    ap.add_argument("--reps", type=int, default=20)
    ap.add_argument("--scenarios", default=",".join(SCENARIOS))
    ap.add_argument("--policies", default=",".join(POLICIES))
    ap.add_argument("--loads", default="0.6,0.85")
    ap.add_argument("--jobs", type=int, default=40)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    ucpu = unit_cpu_seconds()
    nominal = UNITS * ucpu / QUOTA  # wall seconds for a normal task
    m = Master(args.workers)
    meta = {"meta": True, "unit_cpu_us": ucpu * 1e6, "nominal_task_s": nominal, "workers": args.workers,
            "quota": QUOTA, "period": PERIOD, "python": sys.version.split()[0], "cpus": sorted(os.sched_getaffinity(0)),
            "mode": args.mode, "argv": sys.argv[1:]}
    out = open(args.out, "a")
    out.write(json.dumps(meta) + "\n")
    out.flush()
    print(meta, file=sys.stderr)
    policies = args.policies.split(",")
    try:
        if args.mode == "single":
            for rep in range(args.reps):
                for sc in args.scenarios.split(","):
                    # Same tasks, slow node and episodes for every policy in a rep.
                    for pol in policies:
                        rng = random.Random(args.seed * 1000 + rep * 10 + SCENARIOS.index(sc))
                        tasks = make_tasks(rng, args.tasks, sc)
                        m.configure(sc, rng, horizon=30, ep_len=nominal)
                        t = time.monotonic()
                        r = m.run(pol, [Job(0, 0.0, tasks)])
                        r.update(scenario=sc, rep=rep, wall=time.monotonic() - t)
                        out.write(json.dumps(r) + "\n")
                        out.flush()
                        print(sc, pol, rep, round(r["jct"][0], 3), round(r["extra_work"], 3), file=sys.stderr)
        else:
            job_tasks = 24
            for rep in range(args.reps):
                for load in [float(x) for x in args.loads.split(",")]:
                    for pol in policies:
                        rng = random.Random(args.seed * 1000 + rep * 10 + int(load * 100))
                        # Mean job work job_tasks*nominal over workers slots.
                        lam = load * args.workers / (job_tasks * nominal)
                        t, jobs = 0.0, []
                        for k in range(args.jobs):
                            t += rng.expovariate(lam)
                            jobs.append(Job(k, t, make_tasks(rng, job_tasks, "noisy")))
                        m.configure("noisy", rng, horizon=t * 3 + 30, ep_len=nominal)
                        t1 = time.monotonic()
                        r = m.run(pol, jobs)
                        r.update(scenario="noisy", load=load, rep=rep, wall=time.monotonic() - t1)
                        out.write(json.dumps(r) + "\n")
                        out.flush()
                        js = sorted(r["jct"])
                        print(load, pol, rep, round(sum(js) / len(js), 3), round(r["extra_work"], 3), file=sys.stderr)
    finally:
        m.close()


if __name__ == "__main__":
    main()
