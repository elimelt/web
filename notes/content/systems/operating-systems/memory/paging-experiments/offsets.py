"""Print the two kernel offsets walk.h needs, read from the kernel's own type
information, as compiler flags.

    gcc -O2 $(python3 offsets.py) -o dump_tables dump_tables.c
"""
import struct
import sys

raw = open("/sys/kernel/btf/vmlinux", "rb").read()
_, _, _, head, type_off, type_len, str_off, _ = struct.unpack_from("<HBBIIIII", raw)
strings = head + str_off
EXTRA = {1: 4, 3: 12, 14: 4, 17: 4}  # INT, ARRAY, VAR, DECL_TAG


def name(at):
    return raw[strings + at : raw.index(b"\0", strings + at)].decode()


types, at, end = [None], head + type_off, head + type_off + type_len
while at < end:
    n, info, size = struct.unpack_from("<III", raw, at)
    kind, count, flag = info >> 24 & 31, info & 0xFFFF, info >> 31
    at += 12
    members = []
    if kind in (4, 5):  # struct, union
        for _ in range(count):
            m, t, off = struct.unpack_from("<III", raw, at)
            members.append((name(m), t, (off & 0xFFFFFF if flag else off) // 8))
            at += 12
    else:
        at += {6: 8, 13: 8, 15: 12, 19: 12}.get(kind, 0) * count + EXTRA.get(kind, 0)
    types.append((kind, name(n), members))


def find(members, field):
    """The offset of a field, looking inside unnamed structs too."""
    for m, t, off in members:
        if m == field:
            return off
        if not m and types[t][0] in (4, 5):
            inner = find(types[t][2], field)
            if inner is not None:
                return off + inner


def offset(struct_name, field):
    return next(find(t[2], field) for t in types[1:] if t[0] == 4 and t[1] == struct_name)


sys.stdout.write(f"-DTASK_MM={offset('task_struct', 'mm')} -DMM_PGD={offset('mm_struct', 'pgd')}\n")
