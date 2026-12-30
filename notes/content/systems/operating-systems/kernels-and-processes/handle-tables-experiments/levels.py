"""Change one thing through a descriptor, then look for the change through
three others: a dup of it, the copy a forked child got before the change, and
a second open of the same path. Usage: python3 levels.py > levels.txt"""
import fcntl
import json
import os
import tempfile


def flags(f):
    return fcntl.fcntl(f, fcntl.F_GETFL)


def set_flag(bit):
    return (lambda f: fcntl.fcntl(f, fcntl.F_SETFL, flags(f) | bit), lambda f: flags(f) & bit)


def is_open(f):
    try:
        os.fstat(f)
        return True
    except OSError:
        return False


CHANGES = {
    "close": (os.close, is_open),
    "close-on-exec": (lambda f: fcntl.fcntl(f, fcntl.F_SETFD, 1), lambda f: fcntl.fcntl(f, fcntl.F_GETFD)),
    "position": (lambda f: os.lseek(f, 7, 0), lambda f: os.lseek(f, 0, 1)),
    "append": set_flag(os.O_APPEND),
    "non-blocking": set_flag(os.O_NONBLOCK),
    "contents": (lambda f: os.pwrite(f, b"y", 0), lambda f: os.pread(f, 1, 0).decode()),
    "size": (lambda f: os.ftruncate(f, 3), lambda f: os.fstat(f).st_size),
    "permissions": (lambda f: os.fchmod(f, 0o400), lambda f: os.fstat(f).st_mode),
}


def who_sees(change, look):
    with tempfile.TemporaryDirectory() as d:
        path = d + "/f"
        with open(path, "w") as f:
            f.write("x" * 100)
        a = os.open(path, os.O_RDWR)
        dup, second = os.dup(a), os.open(path, os.O_RDWR)
        before = look(dup), look(second)
        done_r, done_w = os.pipe()
        go_r, go_w = os.pipe()
        if os.fork() == 0:
            first = look(a)
            os.write(done_w, b"r")
            os.read(go_r, 1)
            os.write(done_w, json.dumps(look(a) != first).encode())
            os._exit(0)
        os.read(done_r, 1)
        change(a)
        os.write(go_w, b"g")
        child = json.loads(os.read(done_r, 99))
        os.wait()
        return look(dup) != before[0], child, look(second) != before[1]


print(f"{'changed':15}{'dup':8}{'child':8}second open")
for name, (change, look) in CHANGES.items():
    print(f"{name:15}" + "".join(f"{'sees it' if s else '-':8}" for s in who_sees(change, look)).rstrip())
