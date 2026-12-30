#!/usr/bin/env python3
"""Runs the commands of commands.txt as uid 1000 under every combination of
`unshare -Ur` and five more namespaces, and writes commands.json. Run as root:
only root can make the ext4 disk that uid 1000 then owns. Nothing outside the
new namespaces changes: whatever is refused leaves no trace, and the one value
written to kernel.panic is the one it already has."""
import json, os, platform, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
LETTERS = "mnuip"
AS_USER = ["setpriv", "--reuid", "1000", "--regid", "1000", "--clear-groups", "--reset-env"]


def sh(*cmd):
    return subprocess.run(cmd, check=True, capture_output=True, text=True).stdout.strip()


def workdir(top, loop):
    d = tempfile.mkdtemp(dir=top)
    for f in ("inside.py", "commands.txt"):
        shutil.copy(f"{HERE}/{f}", d)
    open(f"{d}/mine", "w").close()
    os.mknod(f"{d}/disk", 0o600 | 0o060000, os.stat(loop).st_rdev)
    for p in (d, f"{d}/mine", f"{d}/disk"):
        os.chown(p, 1000, 1000)
    return d


def main():
    assert os.geteuid() == 0 and open("/proc/sys/kernel/panic").read().strip() == "1"
    top = tempfile.mkdtemp(prefix="ns-", dir="/var/tmp")
    os.chmod(top, 0o755)
    sh("truncate", "-s", "8M", f"{top}/image")
    sh("mkfs.ext4", "-q", f"{top}/image")
    loop = sh("losetup", "--find", "--show", f"{top}/image")
    runs = {}
    try:
        # the disk is a good one: the host's root can mount it
        sh("unshare", "-m", "mount", "-t", "ext4", loop, "/mnt")
        for user in (False, True):
            for bits in range(32):
                letters = "".join(c for i, c in enumerate(LETTERS) if bits >> i & 1)
                flags = ("-Ur" if user else "-") + letters
                cmd = [] if flags == "-" else ["unshare", flags] + (["-f"] if "p" in letters else [])
                d = workdir(top, loop)
                r = subprocess.run(AS_USER + cmd + ["/usr/bin/python3", f"{d}/inside.py", d],
                                   capture_output=True, text=True, timeout=120)
                runs[flags] = json.loads(r.stdout) if r.returncode == 0 else r.stderr.strip()
                if runs[flags].__class__ is list:
                    for x in runs[flags]:
                        x[1] = x[1].replace(d, ".")
    finally:
        sh("losetup", "-d", loop)
        shutil.rmtree(top)
    commands = open(f"{HERE}/commands.txt").read().splitlines()
    with open(f"{HERE}/commands.json", "w") as f:
        json.dump({"kernel": platform.release(), "commands": commands, "runs": runs}, f, indent=0)


if __name__ == "__main__":
    sys.exit(main())
