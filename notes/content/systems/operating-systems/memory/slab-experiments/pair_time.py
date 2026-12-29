#!/usr/bin/env python3
"""Times kmalloc(16) + kfree on the running kernel, without a module (needs root).

A small BPF program calls the kernel's bpf_lookup_system_key, which does one kmalloc of
16 bytes, and bpf_key_put, which does one kfree. The control makes the same first call with
an id the kernel refuses, so it returns before the kmalloc. Prints one JSON line."""
import ctypes, json, os, platform, statistics, struct

libc = ctypes.CDLL(None, use_errno=True)
NS, INSNS = 5, 1000  # helper number of bpf_ktime_get_ns, pairs in one run


def bpf(cmd, attr):
    buf = ctypes.create_string_buffer(attr, len(attr))
    r = libc.syscall(321, cmd, buf, len(attr))
    return r, ctypes.get_errno(), buf.raw


def function_ids(names):
    """BTF ids of kernel functions, read from /sys/kernel/btf/vmlinux."""
    raw = open("/sys/kernel/btf/vmlinux", "rb").read()
    head, t_off, t_len, s_off, _ = struct.unpack_from("<IIIII", raw, 4)
    pos, end, strings, ids, n = head + t_off, head + t_off + t_len, head + s_off, {}, 1
    extra = {1: 4, 3: 12, 14: 4, 17: 4}  # int, array, var, decl_tag
    each = {4: 12, 5: 12, 6: 8, 13: 8, 15: 12, 19: 12}  # struct, union, enum, params, datasec, enum64
    while pos < end:
        name, info, _ = struct.unpack_from("<III", raw, pos)
        kind, vlen = (info >> 24) & 31, info & 0xFFFF
        if kind == 12:  # function
            at = strings + name
            word = raw[at : raw.index(b"\0", at)].decode()
            if word in names:
                ids[word] = n
        pos += 12 + extra.get(kind, 0) + vlen * each.get(kind, 0)
        n += 1
    return ids


def ins(op, dst=0, src=0, off=0, imm=0):
    return struct.pack("<BBhi", op, src << 4 | dst, off, imm)


def program(key, batch, ids):
    get, put = ids["bpf_lookup_system_key"], ids["bpf_key_put"]
    call = lambda f: ins(0x85, 0, 2, 0, f)
    p = [ins(0x85, imm=NS), ins(0xBF, 7, 0), ins(0xB7, 6, imm=INSNS // batch)]
    top = len(p)
    for i in range(batch):  # take them all, remember them on the stack
        p += [ins(0xB7, 1, imm=key), call(get), ins(0x7B, 10, 0, -8 * (i + 1))]
    for i in range(batch):  # give them back in the same order
        p += [ins(0x79, 1, 10, -8 * (i + 1)), ins(0x15, 1, 0, 1), call(put)]
    p += [ins(0x07, 6, imm=-1), ins(0x55, 6, 0, top - len(p) - 2)]
    p += [ins(0x85, imm=NS), ins(0x1F, 0, 7), ins(0x95)]
    return b"".join(p)


def load(code):
    ib, lic, log = (ctypes.create_string_buffer(b, n) for b, n in ((code, len(code)), (b"GPL", 4), (b"", 1 << 20)))
    a = struct.pack("<IIQQIIQII16sII", 31, len(code) // 8, ctypes.addressof(ib), ctypes.addressof(lic), 1, 1 << 20,
                    ctypes.addressof(log), 0, 1 << 4, b"pair", 0, 0)
    fd, e, _ = bpf(5, a.ljust(144, b"\0"))
    if fd < 0:
        raise SystemExit(f"{os.strerror(e)}\n{log.value.decode()[-1500:]}")
    return fd


def run(fd):
    r, e, out = bpf(10, struct.pack("<II", fd, 0).ljust(80, b"\0"))
    if r < 0:
        raise OSError(e, os.strerror(e))
    return struct.unpack_from("<I", out, 4)[0] / INSNS


ids = function_ids({"bpf_lookup_system_key", "bpf_key_put"})
os.sched_setaffinity(0, {2})
result = {"kernel": platform.release(), "pairs_per_run": INSNS, "runs": 2000}
for batch in (1, 20):
    fds = {"control": load(program(77, batch, ids)), "pair": load(program(0, batch, ids))}
    t = {k: [] for k in fds}
    for _ in range(2000):
        for k, fd in fds.items():
            t[k].append(run(fd))
    result[f"batch_{batch}"] = {k: [round(q, 2) for q in statistics.quantiles(v, n=20)][0::9] for k, v in t.items()}
print(json.dumps(result))
