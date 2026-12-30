#!/usr/bin/env python3
"""Runs the commands of commands.txt as uid 0 in containers that runc starts with
Docker's default capabilities, masked and read-only paths and devices, and writes
containers.json. Docker's seccomp filter is left out, so that every refusal is one
of the checks the page is about. Run as root, with runc installed."""
import json, os, shutil, subprocess, sys, tempfile
from commands import HERE, sh, workdir

# moby/moby, daemon/pkg/oci/caps/defaults.go and daemon/pkg/oci/defaults.go
CAPS = """CHOWN DAC_OVERRIDE FSETID FOWNER MKNOD NET_RAW SETGID SETUID SETFCAP
SETPCAP NET_BIND_SERVICE SYS_CHROOT KILL AUDIT_WRITE""".split()
READONLY = ["/proc/bus", "/proc/fs", "/proc/irq", "/proc/sys", "/proc/sysrq-trigger"]
REMAP = [{"containerID": 0, "hostID": 100000, "size": 65536}]
RUNS = {
    "docker": {},
    "docker, /proc/sys writable": {"readonly": []},
    "docker, remapped": {"remap": True},
    "docker + SYS_ADMIN": {"caps": ["SYS_ADMIN"]},
    "docker + SYS_ADMIN, remapped": {"caps": ["SYS_ADMIN"], "remap": True},
}


def bind(src, dst, *more):
    return {"destination": dst, "type": "bind", "source": src, "options": ["rbind", *more]}


def config(rootfs, work, vol, loop, readonly=READONLY, remap=False, caps=()):
    names = [f"CAP_{c}" for c in [*CAPS, *caps]]
    dev = os.stat(loop).st_rdev
    old = ["nosuid", "noexec", "nodev"]
    spec = {
        "ociVersion": "1.2.0",
        "process": {
            "user": {"uid": 0, "gid": 0}, "cwd": "/work", "noNewPrivileges": False,
            "args": ["/usr/bin/python3", "/work/inside.py", "/work"],
            "env": ["PATH=/usr/sbin:/usr/bin:/sbin:/bin"],
            "capabilities": {k: names for k in ("bounding", "permitted", "effective")},
        },
        "root": {"path": rootfs},
        "mounts": [
            {"destination": "/proc", "type": "proc", "source": "proc", "options": old},
            {"destination": "/dev", "type": "tmpfs", "source": "tmpfs", "options": ["nosuid", "mode=755"]},
            *[bind(d, d, "ro") for d in ("/usr", "/etc")],
            bind(work, "/work"), bind(vol, "/vol"),
        ],
        "linux": {
            "namespaces": [{"type": t} for t in ("mount", "network", "uts", "pid", "ipc")],
            "readonlyPaths": readonly,
            "maskedPaths": ["/proc/kcore", "/proc/keys", "/proc/timer_list"],
            # as with --device: the container may open the disk
            "resources": {"devices": [
                {"allow": False, "access": "rwm"},
                {"allow": True, "type": "c", "access": "m"}, {"allow": True, "type": "b", "access": "m"},
                {"allow": True, "type": "b", "major": os.major(dev), "minor": os.minor(dev), "access": "rwm"},
            ]},
        },
    }
    if remap:
        spec["linux"]["namespaces"].append({"type": "user"})
        spec["linux"].update(uidMappings=REMAP, gidMappings=REMAP)
    return spec


def main():
    assert os.geteuid() == 0
    top = tempfile.mkdtemp(prefix="ns-", dir="/var/tmp")
    os.chmod(top, 0o755)
    sh("truncate", "-s", "8M", f"{top}/image")
    sh("mkfs.ext4", "-q", f"{top}/image")
    loop = sh("losetup", "--find", "--show", f"{top}/image")
    out = {}
    try:
        for i, (name, opts) in enumerate(RUNS.items()):
            box = f"{top}/{i}"
            for d in ("proc", "dev", "usr", "etc", "mnt", "work", "vol", "tmp"):
                os.makedirs(f"{box}/rootfs/{d}")
            for link in ("bin", "sbin", "lib", "lib64"):
                os.symlink(f"usr/{link}", f"{box}/rootfs/{link}")
            os.mkdir(f"{box}/vol")
            os.chmod(f"{box}/vol", 0o777)
            work = workdir(box, loop)
            root = 100000 if opts.get("remap") else 0
            for p in (work, f"{work}/mine", f"{work}/disk"):
                os.chown(p, root, root)
            with open(f"{work}/commands.txt", "a") as f:
                f.write("touch /vol/new\n")
            with open(f"{box}/config.json", "w") as f:
                json.dump(config(f"{box}/rootfs", work, f"{box}/vol", loop, **opts), f)
            r = subprocess.run(["runc", "--root", f"{top}/state", "run", "--bundle", box, f"nsnote{i}"],
                               capture_output=True, text=True, timeout=100, stdin=subprocess.DEVNULL)
            if r.returncode:
                raise RuntimeError(f"{name}: {r.stderr}")
            commands = open(f"{work}/commands.txt").read().splitlines()
            out[name] = {"owner of /vol/new on the host": os.stat(f"{box}/vol/new").st_uid,
                         "commands": dict(zip(commands, json.loads(r.stdout)))}
    finally:
        sh("losetup", "-d", loop)
        shutil.rmtree(top)
    with open(f"{HERE}/containers.json", "w") as f:
        json.dump({"runc": sh("runc", "--version").split("\n")[0], "runs": out}, f, indent=1)


if __name__ == "__main__":
    sys.exit(main())
