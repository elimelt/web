"""Which everyday commands open a file that nobody means to use?

Works in one temporary folder. A watch (inotify) on the decoy counts how often
each command opens or reads it. Writes touch.txt.
"""
import ctypes
import os
import pathlib
import struct
import subprocess
import tempfile

IN_ACCESS, IN_OPEN = 0x1, 0x20
libc = ctypes.CDLL(None, use_errno=True)

COMMANDS = [
    ("list the folder with details", "ls -lR share"),
    ("find files by name", "find share -name '*.txt'"),
    ("add up sizes", "du -sb share"),
    ("search all files for a word", "grep -r made-up share"),
    ("make a full backup", "tar cf backup.tar share"),
    ("copy the folder", "cp -a share copy"),
]


def main():
    rows = []
    with tempfile.TemporaryDirectory() as tmp:
        share = pathlib.Path(tmp, "share")
        share.mkdir()
        for name in ("rota.txt", "menu.txt", "old-logins.txt"):
            (share / name).write_text(f"{name}: a made-up file\n" * 20)
        watch = libc.inotify_init1(os.O_NONBLOCK)
        decoy = os.fsencode(share / "old-logins.txt")
        if libc.inotify_add_watch(watch, decoy, IN_ACCESS | IN_OPEN) < 0:
            raise OSError(ctypes.get_errno(), "no watch")
        for what, command in COMMANDS:
            subprocess.run(command, shell=True, cwd=tmp, capture_output=True, check=True)
            try:
                data = os.read(watch, 65536)
            except BlockingIOError:
                data = b""
            opened = 0
            while data:
                _, mask, _, size = struct.unpack_from("iIII", data)
                opened += bool(mask & IN_OPEN)
                data = data[16 + size :]
            rows.append((what, command, f"opened {opened}x" if opened else "not opened"))
        os.close(watch)
    text = "".join(f"{w:<34}{c:<30}{r}\n" for w, c, r in rows)
    pathlib.Path(__file__).with_name("touch.txt").write_text(text)
    print(text, end="")


if __name__ == "__main__":
    main()
