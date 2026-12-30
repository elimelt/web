"""Runs sessions.json with the real rm, mv and ln on two 64 MB ext4 volumes
and writes what each command did to recorded.json. Run as root:

    sudo python3 -I record.py

Mounts are private to the script. One step is [error, rows, held, used]:
rows of /srv then /mnt as "name number links size", with "> path > number"
for a symbolic link and the file it leads to; held as "number links size";
used space in KiB, as df gives it. Numbers count files in the order seen.
"""
import json
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
VOLUMES = ["/srv", "/mnt"]
MB = 1 << 20


def sh(*args):
    subprocess.run(args, check=True)


def snapshot(seen, held):
    def number(st):
        return seen.setdefault((st.st_dev, st.st_ino), len(seen))

    rows, used = [], []
    for v in VOLUMES:
        for name in sorted(os.listdir(v)):
            if name == "lost+found":
                continue
            path = f"{v}/{name}"
            st = os.lstat(path)
            line = f"{path} {number(st)} {st.st_nlink} {st.st_size}"
            if os.path.islink(path):
                try:
                    to = number(os.stat(path))
                except OSError:
                    to = "nowhere"
                line += f" > {os.readlink(path)} > {to}"
            rows.append(line)
        f = os.statvfs(v)
        used.append((f.f_blocks - f.f_bfree) * f.f_frsize // 1024)
    if held:
        st = os.fstat(held.fileno())
        held = f"{number(st)} {st.st_nlink} {st.st_size}"
    return [rows, held or None, used]


def session(lines):
    for v in VOLUMES:
        sh("find", v, "-mindepth", "1", "-not", "-name", "lost+found", "-delete")
    held = open("/srv/app.log", "wb", 0)
    held.write(bytes(40 * MB))
    for path, data in [("/srv/notes.txt", b"hello\n"),
                       ("/srv/clip.mp4", bytes(12 * MB)),
                       ("/mnt/photos.tar", bytes(6 * MB))]:
        with open(path, "wb") as f:
            f.write(data)
    real = f"/proc/{os.getpid()}/fd/{held.fileno()}"
    seen, steps = {}, [["", *snapshot({}, held)]]
    snapshot(seen, held)
    for line in lines:
        error = ""
        if line == "kill 812":
            held.close()
            held = None
        else:
            r = subprocess.run(["bash", "-c", line.replace("/proc/812/fd/3", real)],
                               cwd="/srv", capture_output=True, text=True)
            error = r.stderr.strip().replace(real, "/proc/812/fd/3")
        steps.append([error, *snapshot(seen, held)])
    if held:
        held.close()
    return steps


def main():
    if "inside" not in sys.argv:
        with tempfile.TemporaryDirectory() as d:
            sh("unshare", "--mount", sys.executable, "-I", __file__, "inside", d)
        return
    for v in VOLUMES:
        img = f"{sys.argv[2]}{v}.img"
        sh("truncate", "-s", "64M", img)
        sh("mkfs.ext4", "-q", "-F", "-m", "0", "-O", "^has_journal", img)
        sh("mount", "-o", "loop", img, v)
    size = [os.statvfs(v).f_blocks * os.statvfs(v).f_frsize for v in VOLUMES]
    with open(f"{HERE}/sessions.json") as f:
        sessions = json.load(f)
    out = {"size": size, "sessions": [session(s) for s in sessions]}
    os.chdir("/")
    for v in VOLUMES:
        sh("umount", v)
    with open(f"{HERE}/recorded.json", "w") as f:
        json.dump(out, f, separators=(",", ":"), ensure_ascii=False)


main()
