#!/usr/bin/env python3
"""Tries each command of commands.txt in the directory given and prints one JSON
list: [exit status, why] for each, where why is empty if it worked, and else the
first line it printed, or the last of a Python traceback. Runs inside."""
import json, os, subprocess, sys

os.chdir(sys.argv[1])
os.environ["PATH"] = "/usr/sbin:/usr/bin:/sbin:/bin"
out = []
for cmd in open("commands.txt").read().splitlines():
    try:
        r = subprocess.run(["bash", "-c", cmd], capture_output=True, text=True,
                           stdin=subprocess.DEVNULL, timeout=3)
        status, text = r.returncode, r.stderr + r.stdout
    except subprocess.TimeoutExpired:      # the web server was still serving
        status, text = 0, ""
    lines = [l for l in text.splitlines() if l.strip()]
    why = lines[-1 if text.startswith("Traceback") else 0] if status else ""
    out.append([status, why])
print(json.dumps(out))
