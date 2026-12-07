"""Summarize the raw JSON lines into the tables used in the note.

  python3 summarize.py > summary.txt
"""
import json, os, statistics as st
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))


def rows(name):
    p = os.path.join(HERE, name)
    return [json.loads(l) for l in open(p)] if os.path.exists(p) else []


def ms(xs):
    return (st.mean(xs), st.stdev(xs) if len(xs) > 1 else 0.0)


def fsync():
    print("## fsync latency (fsync_lat, 3000 x 8 KiB write + sync, 3 runs)")
    by = defaultdict(list)
    for line in open(os.path.join(HERE, "fsync.txt")):
        if line.startswith("{"):
            r = json.loads(line)
            by[r["mode"]].append(r)
    for m, rs in by.items():
        print(f"{m:10s} ops/s " + ", ".join(f"{r['ops_per_s']:.0f}" for r in rs) +
              " | p50 us " + ", ".join(f"{r['p50_us']:.0f}" for r in rs) +
              " | p99 us " + ", ".join(f"{r['p99_us']:.0f}" for r in rs))
    print()


def groupcommit():
    print("## group commit (mean ± sd over runs)")
    g = defaultdict(list)
    for r in rows("groupcommit.jsonl"):
        g[(r["mode"], r["clients"])].append(r)
    modes = ["sync_on", "commit_delay_60", "sync_off"]
    print("clients | " + " | ".join(f"{m} tps, commits/flush" for m in modes))
    for n in sorted({k[1] for k in g}):
        cells = []
        for m in modes:
            rs = g[(m, n)]
            t = ms([r["tps"] for r in rs])
            c = ms([r["tx_per_sync"] for r in rs])
            fl = ms([r["wal_sync_ms"] * 1000 / r["wal_sync"] for r in rs])
            cells.append(f"{t[0]:.0f} ± {t[1]:.0f}, {c[0]:.2f} ± {c[1]:.2f} (flush {fl[0]:.0f} us, n={len(rs)})")
        print(f"{n:3d} | " + " | ".join(cells))
    print()


def crash():
    print("## crash tests")
    for mode in ["on", "off"]:
        rs = [r for r in rows("crash.jsonl") if r["mode"] == mode]
        if not rs:
            continue
        print(f"synchronous_commit={mode}: {len(rs)} crashes; acked per crash " +
              ", ".join(str(r["acked"]) for r in rs) + "; lost acked " + ", ".join(str(r["lost_acked"]) for r in rs) +
              "; in flight " + ", ".join(f"{r['in_flight_committed']}/{r['in_flight']}" for r in rs) +
              "; redo s " + ", ".join(str(r["redo_elapsed_s"]) for r in rs) +
              "; restart s " + ", ".join(str(r["restart_s"]) for r in rs))
    print()


def redo():
    print("## redo time vs WAL since checkpoint")
    g = defaultdict(list)
    for r in rows("redo.jsonl"):
        g[r["target_mb"]].append(r)
    for t in sorted(g):
        rs = g[t]
        mb = ms([r["redo_mb"] for r in rs])
        el = ms([r["redo_elapsed_s"] for r in rs])
        ck = ms([r["eor_ckpt_s"] for r in rs if r["eor_ckpt_s"] is not None] or [0])
        rd = ms([r["start_to_ready_s"] for r in rs])
        rate = ms([r["redo_mb"] / r["redo_elapsed_s"] for r in rs if r["redo_elapsed_s"]])
        cpu = ms([(r["redo_cpu_user_s"] + r["redo_cpu_sys_s"]) / r["redo_elapsed_s"] for r in rs if r["redo_elapsed_s"]])
        print(f"target {t:5d} MB: replayed {mb[0]:.0f} ± {mb[1]:.0f} MB, redo {el[0]:.2f} ± {el[1]:.2f} s "
              f"({rate[0]:.0f} ± {rate[1]:.0f} MB/s, CPU {100*cpu[0]:.0f}%), end-of-recovery checkpoint {ck[0]:.2f} ± {ck[1]:.2f} s, "
              f"start to ready {rd[0]:.2f} ± {rd[1]:.2f} s (n={len(rs)})")
        print("    redo s per run: " + ", ".join(str(r["redo_elapsed_s"]) for r in rs) +
              "; start to ready s: " + ", ".join(str(r["start_to_ready_s"]) for r in rs))
        ws = [r for r in rs if r.get("wal_records")]
        if ws:
            rec = ms([r["wal_records"] for r in ws])
            fpi = ms([100 * r["wal_fpi_bytes"] / (r["wal_fpi_bytes"] + r["wal_rec_bytes"]) for r in ws])
            com = ms([r["wal_commits"] for r in ws])
            us = ms([1e6 * r["redo_elapsed_s"] / r["wal_records"] for r in ws])
            print(f"    pg_waldump (n={len(ws)}): {rec[0]:,.0f} ± {rec[1]:,.0f} records, {com[0]:,.0f} commits, "
                  f"full-page images {fpi[0]:.0f}% of bytes, redo {us[0]:.2f} ± {us[1]:.2f} us per record")


if __name__ == "__main__":
    fsync()
    groupcommit()
    crash()
    redo()
