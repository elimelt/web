"""Drive vim in a pseudo-terminal with human-like pauses.

Usage: python3 typist.py
Run from the directory holding lapi.c and lcode.c. Types at 20 characters
per second, saves with :w, and pauses 6 s after each save so that vim's
'updatetime' (4 s) elapses and it syncs its swap file, as during real
editing. Edits lapi.c (12 saves), then lcode.c (6 saves), then quits.
"""
import os
import pty
import select
import sys
import time

CHAR_DELAY = 0.05
PAUSE_AFTER_SAVE = 6.0


def drain(fd, seconds):
    end = time.time() + seconds
    while True:
        left = end - time.time()
        if left <= 0:
            return
        r, _, _ = select.select([fd], [], [], left)
        if r:
            try:
                os.read(fd, 65536)
            except OSError:
                return


def typ(fd, text):
    for ch in text:
        os.write(fd, ch.encode())
        drain(fd, CHAR_DELAY)


def session(fd):
    drain(fd, 1.0)
    for k in range(12):
        typ(fd, f"{40 + 25 * k}Go/* edit {k}: note on the API */\x1b")
        typ(fd, ":w\r")
        drain(fd, PAUSE_AFTER_SAVE)
    typ(fd, ":e lcode.c\r")
    drain(fd, 1.0)
    for k in range(6):
        typ(fd, f"{60 + 40 * k}Go/* edit {k}: code generator */\x1b")
        typ(fd, ":w\r")
        drain(fd, PAUSE_AFTER_SAVE)
    typ(fd, ":q\r")
    drain(fd, 1.0)


pid, fd = pty.fork()
if pid == 0:
    os.environ["TERM"] = "xterm"
    os.execvp("vim", ["vim", "-u", "DEFAULTS", "-i", "NONE", "lapi.c"])
session(fd)
_, status = os.waitpid(pid, 0)
sys.exit(os.waitstatus_to_exitcode(status))
