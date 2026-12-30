"""The same lookups through Unbound, a resolver in wide use: against the honest
servers, and against the liar. Writes unbound.json. Run inside the namespace.

  python3 unbound.py            with `lab.py up`
  python3 unbound.py liar       with `lab.py up liar`

Unbound is found on PATH or in $UNBOUND, unbound-control beside it.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import time

import dns.message
import dns.query
import dns.rcode

from dnslib import section
from record import NAMES, HERE

RUN = "/tmp/dnsnote/unbound"
UNBOUND = os.environ.get("UNBOUND") or shutil.which("unbound")
CONF = f"""server:
  interface: 127.0.0.1@5300
  do-ip6: no
  use-syslog: no
  logfile: "{RUN}/log"
  username: ""
  chroot: ""
  directory: "{RUN}"
  pidfile: "{RUN}/pid"
  module-config: "iterator"
  root-hints: "{RUN}/hints"
remote-control:
  control-enable: yes
  control-interface: "{RUN}/ctl"
"""
HINTS = ". 518400 NS a.root-servers.net.\na.root-servers.net. 518400 A 198.41.0.4\n"


def lookup(name):
    q = dns.message.make_query(name, "A")
    r = dns.query.udp(q, "127.0.0.1", port=5300, timeout=5)
    return {"rcode": dns.rcode.to_text(r.rcode()), "answer": section(r.answer)}


def main(which):
    os.makedirs(RUN, exist_ok=True)
    for f, text in (("conf", CONF), ("hints", HINTS)):
        with open(f"{RUN}/{f}", "w") as out:
            out.write(text)
    p = subprocess.Popen([UNBOUND, "-d", "-c", f"{RUN}/conf"])
    time.sleep(1.5)
    # What Unbound itself asks while it finds the first name.
    watch = subprocess.Popen(["tcpdump", "-i", "lo", "-nl", "dst port 53"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
    time.sleep(1)
    try:
        names = ["www.example.org.", "www.example.com.", "mail.example.com."] if which == "liar" else NAMES
        got = {"lookups": {}}
        for i, n in enumerate(names):
            got["lookups"][n] = lookup(n)
            if i == 0:
                time.sleep(1)
                watch.terminate()
                got["sent for the first"] = [re.sub(r".* > (.*)\.53: \d+\S* (?:\[.*?\] )?(\S+ \S+).*", r"\1 \2", l.strip()) for l in watch.stdout]
            if i == 0 and which == "liar":
                dump = subprocess.run([f"{UNBOUND}-control", "-c", f"{RUN}/conf", "dump_cache"], capture_output=True, text=True, check=True)
                got["cache after the liar's reply"] = [l for l in dump.stdout.splitlines() if "\tIN\t" in l]
    finally:
        p.terminate()
        p.wait()
    path = f"{HERE}/unbound.json"
    old = json.load(open(path)) if os.path.exists(path) else {}
    old[which] = got
    with open(path, "w") as f:
        json.dump(old, f, indent=1)
        f.write("\n")


if __name__ == "__main__":
    main("liar" if "liar" in sys.argv else "honest")
