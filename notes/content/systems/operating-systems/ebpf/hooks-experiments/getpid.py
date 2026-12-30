"""Prints getpid.h: every instruction of the kernel's getpid(), from objdump."""
import re
import subprocess
import sys

out = subprocess.run(["objdump", "-dw", "--disassemble=__x64_sys_getpid", sys.argv[1]], capture_output=True, text=True, check=True).stdout
first = None
print("static const struct { int offset, size; const char *text; } insn[] = {")
for line in out.splitlines():
    m = re.match(r"([0-9a-f]+):\t((?:[0-9a-f]{2} )+)\s*(?:\t(.*))?$", line.strip())
    if not m:
        continue
    at, code, text = int(m[1], 16), m[2].split(), re.sub(r"\s+", " ", m[3] or "").strip()
    text = re.sub(r"[0-9a-f]{16} <(\w+)>", r"\1", re.sub(r"0x[0-9a-f]+\(%rip\)(.*?) # [0-9a-f]+ <(\w+)>", r"\2\1", text))
    first = at if first is None else first
    print(f'\t{{{at - first}, {len(code)}, "{text}"}},')
print("};")
