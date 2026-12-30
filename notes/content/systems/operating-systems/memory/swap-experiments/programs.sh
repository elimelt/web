#!/bin/bash
# programs.sh TREE: samples the memory of the programs in the table with dump.py. TREE is a source tree, here Linux 7.4's.
python3 - "$1" > /tmp/records.json <<'P'
import json, os, sys
out = []
for d, _, files in os.walk(sys.argv[1]):
    for f in files:
        s = os.lstat(os.path.join(d, f))
        out.append(dict(path=os.path.relpath(os.path.join(d, f), sys.argv[1]), size=s.st_size, mtime=s.st_mtime, mode=s.st_mode))
    if len(out) > 90000: break
json.dump(out, sys.stdout)
P
python3 dump.py python-objects python3 -c 'import json, time; d = json.load(open("/tmp/records.json")); print("READY", flush=True); time.sleep(600)'
python3 dump.py v8-objects node -e 'globalThis.d = JSON.parse(require("fs").readFileSync("/tmp/records.json", "utf8")); console.log("READY"); setTimeout(() => {}, 600000)'
python3 dump.py sqlite python3 -c '
import gc, json, sqlite3, time
c = sqlite3.connect(":memory:")
c.execute("create table e(id integer primary key, path text, size int, mtime real, mode int)")
c.executemany("insert into e(path,size,mtime,mode) values(?,?,?,?)", ((r["path"], r["size"], r["mtime"], r["mode"]) for r in json.load(open("/tmp/records.json"))))
c.execute("create index i on e(path)"); c.commit(); gc.collect(); print("READY", flush=True); time.sleep(600)'
python3 dump.py source-text python3 -c 'import glob, sys, time; b = b"".join(open(f, "rb").read() for f in sorted(glob.glob(sys.argv[1] + "/mm/*.c"))) * 2; print("READY", flush=True); time.sleep(600)' "$1"
MIN_MAPPING=30000000 python3 dump.py floats python3 -c 'import numpy as np, time; a = np.random.default_rng(1).standard_normal(8 << 20, dtype=np.float32) * .02; print("READY", flush=True); time.sleep(600)'
AFTER=5 python3 dump.py compiler g++ -O2 -std=c++20 -c -o /dev/null big.cc
zstd -q -19 -c /tmp/records.json | head -c $((4096 * 201)) > compressed.pages
head -c 4M /dev/urandom > random.pages
# Ordinary contents for squeeze.c: a page of each of the first four in turn.
python3 -c '
b = [open(x + ".pages", "rb").read() for x in ("python-objects", "v8-objects", "sqlite", "compiler")]
open("mix.pages", "wb").write(b"".join(x[i * 12288:i * 12288 + 4096] for i in range(1024) for x in b))'
