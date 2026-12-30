"""Compile the programs of the note and write down what gcc, nm and gdb say.

python3 record.py        writes the .txt files beside this script
Recorded with gcc 13.3.0 and gdb 15.1 on x86-64 (Ubuntu 24.04).
"""
import os
import re
import signal
import subprocess
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).parent
GDB = ["gdb", "-q", "-nx", "-batch",
       "-ex", "set debuginfod enabled off", "-ex", "set pagination off"]
# A fixed environment, since its size moves the addresses on the stack.
os.environ.clear()
os.environ.update(PATH="/usr/bin:/bin", LANG="C.UTF-8", PWD="/tmp")
# Lines about gdb's own set-up, not about the program.
NOISE = re.compile(r"^(\[Thread debugging|Using host libthread|\[Inferior|"
                   r"warning: .*libc_start|gdb: warning|\s*$)")


def sh(command, cwd):
    r = subprocess.run(command, shell=True, cwd=cwd, text=True,
                       errors="backslashreplace",  # loose.c may print any byte
                       stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    return f"$ {command}\n{r.stdout.replace('/usr/bin/ld: ', 'ld: ')}"


def session(program, commands, cwd):
    """Run gdb on a program, with each command echoed after a prompt."""
    args = []
    for c in commands:
        args += ["-ex", f"echo (gdb) {c}\\n", "-ex", c]
    out = subprocess.run([*GDB, *args, f"./{program}"], cwd=cwd, text=True,
                         stdout=subprocess.PIPE,
                         stderr=subprocess.STDOUT).stdout
    kept = [l.rstrip() for l in out.splitlines() if not NOISE.match(l)]
    return "\n".join([f"$ gdb -q {program}", *kept]) + "\n"


def stuck(cwd):
    """Attach to two threads that wait for each other's lock."""
    p = subprocess.Popen(["setarch", "-R", "./meet"], cwd=cwd)
    time.sleep(2)
    out = subprocess.run([*GDB, "-p", str(p.pid), "-ex", "thread apply all bt"],
                         cwd=cwd, text=True, stdout=subprocess.PIPE,
                         stderr=subprocess.STDOUT).stdout
    os.kill(p.pid, signal.SIGKILL)
    p.wait()
    return "(gdb) thread apply all bt\n" + out[out.index("\nThread ") + 1:]


def ours(text):
    """The same, without the C library's own frames and most addresses."""
    kept = []
    for l in text.splitlines():
        lock = re.match(r"(#\d+ +)___(pthread_mutex_lock) .*(<\w+>)", l)
        mine = re.match(r"(#\d+ +)0x\w+ in (.* at meet\.c:\d+)", l)
        if l.startswith("Thread "):
            kept.append(" ".join(l.split()[:2]))
        elif lock:
            kept.append(f"{lock[1]}{lock[2]} (mutex={lock[3]})")
        elif mine:
            kept.append(mine[1] + mine[2])
        elif not kept:
            kept.append(l)
    return "\n".join(kept) + "\n"


def main():
    with tempfile.TemporaryDirectory() as t:
        for f in HERE.glob("*.c"):
            (Path(t) / f.name).write_text(f.read_text())
        flags = "-g -O0 -Wall -Wextra"
        save = lambda name, text: (HERE / name).write_text(text)

        build = sh(f"gcc {flags} words.c -o words", t)
        assert build.count("\n") == 1, build
        save("words.txt", session("words", [
            "break 9", "run", "p w", "p &w", "step", "p *s", "next",
            "p w", "p s"], t) + sh("./words", t))
        save("watch.txt", session("words", [
            "break 9", "run", "watch w", "continue", "continue"], t))
        save("watch-memory.txt", session("words", [
            "break 9", "run", "watch -l w", "continue", "continue"], t))
        save("copy.txt", sh(f"gcc {flags} -fno-diagnostics-show-option"
                            " copy.c -o copy", t) + sh("./copy", t))
        save("link.txt", "".join(sh(c, t) for c in [
            "gcc -c -Wall -Wextra count.c main.c", "nm count.o",
            "nm main.o",
            "gcc count.o main.o -o count", "./count"]))

        text = (HERE / "main.c").read_text()
        hidden = text.replace("extern int total;", "extern int step;")
        hidden = hidden.replace("calls, total)", "calls, step)")
        twice = text.replace("extern int total;", "int total;")
        assert hidden != text != twice
        (Path(t) / "hidden.c").write_text(hidden)
        (Path(t) / "twice.c").write_text(twice)
        save("link-errors.txt", "".join(sh(c, t) for c in [
            "gcc -c -Wall hidden.c", "gcc count.o hidden.o",
            "gcc -c -Wall twice.c", "gcc count.o twice.o",
            "gcc -c -fcommon count.c twice.c",
            "gcc count.o twice.o -o merged", "./merged"]))

        save("loose.txt", sh("gcc -g -O0 -Wall loose.c -o loose", t)
             + sh("./loose; echo exit code $?", t))
        sh("gcc -g -O0 -Wall meet.c -o meet", t)
        both = stuck(t)
        save("threads.txt", both)
        save("threads-short.txt", ours(both))


if __name__ == "__main__":
    main()
