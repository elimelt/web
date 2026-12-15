"""Records the kernel's Landlock decisions (Linux 6.18, ABI 7) for open(2)
with read or write access on four files under rulesets of one or two layers.
Each scenario runs in a forked child, since a Landlock domain cannot be removed."""
import ctypes, errno, json, os, sys
libc = ctypes.CDLL(None, use_errno=True)
READ, WRITE, EXEC = 1 << 2, 1 << 1, 1 << 0
ROOT = "/tmp/ll"
FILES = ["a/f0", "a/b/c/f1", "a/x/f2", "y/f3"]

class RulesetAttr(ctypes.Structure):
    _fields_ = [("handled_access_fs", ctypes.c_uint64), ("handled_access_net", ctypes.c_uint64), ("scoped", ctypes.c_uint64)]
class PathBeneath(ctypes.Structure):
    _pack_ = 1
    _fields_ = [("allowed_access", ctypes.c_uint64), ("parent_fd", ctypes.c_int32)]

def add_layer(handled, rules):
    attr = RulesetAttr(handled, 0, 0)
    rfd = libc.syscall(444, ctypes.byref(attr), ctypes.sizeof(attr), 0)
    if rfd < 0: raise OSError(ctypes.get_errno(), "create_ruleset")
    for d, acc in rules:
        fd = os.open(d if d.startswith("/") else os.path.join(ROOT, d), os.O_PATH | os.O_DIRECTORY)
        pb = PathBeneath(acc, fd)
        if libc.syscall(445, rfd, 1, ctypes.byref(pb), 0) < 0: raise OSError(ctypes.get_errno(), "add_rule " + d)
        os.close(fd)
    if libc.prctl(38, 1, 0, 0, 0): raise OSError(ctypes.get_errno(), "nnp")  # PR_SET_NO_NEW_PRIVS
    if libc.syscall(446, rfd, 0) < 0: raise OSError(ctypes.get_errno(), "restrict_self")
    os.close(rfd)

SCEN = [
    ("one layer, read beneath a", [(READ | WRITE, [("a", READ)])]),
    ("one layer, read beneath a and write beneath a/b", [(READ | WRITE, [("a", READ), ("a/b", WRITE)])]),
    ("two layers, read-write beneath a, then read beneath a/b", [(READ | WRITE, [("a", READ | WRITE)]), (READ | WRITE, [("a/b", READ)])]),
    ("two layers handling different rights", [(READ, [("a", READ)]), (WRITE, [("y", WRITE)])]),
    ("one layer, read anywhere, write nowhere", [(READ | WRITE | EXEC, [("/", READ)])]),
    ("one layer, a rule granting an unhandled right", [(READ, [("a", READ | WRITE)] )]),
]

def setup():
    for f in FILES:
        os.makedirs(os.path.dirname(os.path.join(ROOT, f)), exist_ok=True)
        open(os.path.join(ROOT, f), "w").write("x")

def main():
    setup()
    out = []
    for name, layers in SCEN:
        r, w = os.pipe()
        pid = os.fork()
        if pid == 0:
            os.close(r)
            res = {}
            try:
                for handled, rules in layers: add_layer(handled, rules)
                for f in FILES:
                    for mode, flag in (("read", os.O_RDONLY), ("write", os.O_WRONLY)):
                        try: os.close(os.open(os.path.join(ROOT, f), flag)); res[f + ":" + mode] = 0
                        except OSError as e: res[f + ":" + mode] = e.errno
            except OSError as e:
                res = {"setup_error": str(e)}
            os.write(w, json.dumps(res).encode()); os._exit(0)
        os.close(w)
        data = b""
        while True:
            chunk = os.read(r, 65536)
            if not chunk: break
            data += chunk
        os.waitpid(pid, 0)
        res = json.loads(data)
        out.append({"name": name, "layers": [{"handled": h, "rules": [[d, a] for d, a in rules]} for h, rules in layers], "results": res})
        print(name, res)
    json.dump({"kernel": "Linux 6.18.44", "abi": libc.syscall(444, None, 0, 1), "root": ROOT, "files": FILES,
               "rights": {"execute": EXEC, "write_file": WRITE, "read_file": READ}, "scenarios": out}, open("matrix.json", "w"), indent=1)

main()
