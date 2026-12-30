#!/usr/bin/env python3
"""rerun.py KERNEL INITRD OUT WRITES LIMIT_MS precopy|postcopy cap|link GIVE_UP_S [rand|hot]

Migrates a 1 GiB guest that runs dirty-log.c between two QEMU processes, and
writes what QEMU and the guest said to the folder OUT. With "cap" QEMU holds
itself to 32 MiB/s, and drops that for the stop. With "link" it has no cap and
sends through relay.py, which passes on 32 MiB/s whatever QEMU does.
"""
import json, os, pathlib, re, subprocess, sys, time

HERE = pathlib.Path(__file__).parent
sys.path.insert(0, str(HERE))
from qmp import QMP

kernel, initrd, out, writes, limit, mode, how, give_up = sys.argv[1:9]
pattern = sys.argv[9] if len(sys.argv) > 9 else "rand"
out = pathlib.Path(out)
out.mkdir(parents=True)
port = 40000 + os.getpid() % 10000 * 2
to = port + 1 if how == "link" else port
relay = subprocess.Popen([sys.executable, HERE / "relay.py", str(port + 1), str(port), str(32 << 20)]) if how == "link" else None

base = ["qemu-system-x86_64", "-accel", "tcg", "-cpu", "qemu64", "-m", "1024", "-smp", "1", "-display", "none", "-no-reboot",
        "-kernel", kernel, "-initrd", initrd, "-append", f"console=ttyS0 quiet work=dirty,256,{writes},{pattern}",
        "-msg", "timestamp=on", "-trace", "migrate_pending_exact"]


def start(who, *extra):
    return subprocess.Popen([*base, "-serial", f"file:{out}/{who}.log", "-qmp", f"unix:{out}/{who}.sock,server=on,wait=off",
                             "-D", f"{out}/{who}.trace", *extra])


src, dst = start("src"), start("dst", "-incoming", f"tcp:127.0.0.1:{port}")
rec = dict(writes=int(writes), limit_ms=int(limit), mode=mode, how=how, pattern=pattern)
try:
    log, began = out / "src.log", time.time()
    while not log.exists() or "pages ready" not in log.read_text(errors="ignore"):
        assert time.time() - began < 120, "the guest did not boot"
        time.sleep(0.5)
    time.sleep(4)
    q, q2 = QMP(f"{out}/src.sock"), QMP(f"{out}/dst.sock")
    if mode == "postcopy":
        for x in (q, q2):
            x.cmd("migrate-set-capabilities", capabilities=[dict(capability="postcopy-ram", state=True)])
    q.cmd("migrate-set-parameters", **{"max-bandwidth": 10 << 30 if relay else 32 << 20, "downtime-limit": int(limit),
                                       "max-postcopy-bandwidth": 32 << 20})
    q.cmd("migrate", uri=f"tcp:127.0.0.1:{to}")
    began, polls, switched = time.time(), [], None
    while True:
        m = q.cmd("query-migrate")
        ram, t = m.get("ram", {}), time.time() - began
        polls.append([round(t, 3), ram.get("remaining"), ram.get("dirty-sync-count")])
        # Post-copy takes over after the first full pass.
        if mode == "postcopy" and not switched and ram.get("dirty-sync-count", 0) >= 2:
            q.cmd("migrate-start-postcopy")
            switched = t
        if m["status"] in ("completed", "failed"):
            status = m["status"]
            break
        if t > float(give_up):
            q.cmd("migrate_cancel")
            status = "not in time"
            break
        time.sleep(0.05)
    rec.update(status=status, total_ms=m.get("total-time"), downtime_ms=m.get("downtime"), expected_downtime_ms=m.get("expected-downtime"),
               syncs=ram.get("dirty-sync-count"), page_requests=ram.get("postcopy-requests"), switched_s=switched, polls=polls)
    if status == "completed":
        time.sleep(5)
finally:
    for p in filter(None, (src, dst, relay)):
        p.kill()
rec["exact_pages"] = [int(b) // 4096 for b in re.findall(r"exact pending size (\d+)", (out / "src.trace").read_text())]
rec["guest"] = {w: re.findall(r"W ([\d.]+) (\d+)", (out / f"{w}.log").read_text(errors="ignore")) for w in ("src", "dst")}
(out / "rec.json").write_text(json.dumps(rec))
print(json.dumps({k: v for k, v in rec.items() if k not in ("polls", "guest", "exact_pages")}))
