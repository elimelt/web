"""Runs the PTX of a straight-line kernel on the CPU, all threads of a block at once.

It knows only the instructions that the kernels of this note compile to, and
stops at any other. Memory is one byte array; loads and stores outside the
arrays it was given are an error. Every access is recorded, per thread.
"""
import re

import numpy as np

TYPES = {"f32": np.float32, "b32": np.uint32, "s32": np.int32, "u32": np.uint32,
         "u64": np.uint64, "s64": np.int64, "b64": np.uint64}


def parse(ptx):
    """Returns (parameter names, list of (guard, op, operands), labels)."""
    body = ptx[ptx.index(".visible .entry"):]
    head, body = body.split("{", 1)
    params = re.findall(r"\.param\s+\.\w+[^,\n]*?(\w+_param_\d+)", head)
    body = body[:re.search(r"^\}", body, re.M).start()]
    body = re.sub(r"//[^\n]*", "", body)
    code, labels = [], {}
    for line in body.split("\n"):
        line = line.strip()
        if m := re.fullmatch(r"(\$\w+):", line):
            labels[m[1]] = len(code)
        elif line and not line.startswith("."):
            m = re.fullmatch(r"(?:@(!?)(%\w+)\s+)?([a-z][\w.]*)\s*(.*);", line)
            assert m, line
            guard = (m[2], m[1] != "!") if m[2] else None
            groups = re.findall(r"\{[^}]*\}|\[[^\]]*\]|[^,\s]+", m[4])
            code.append((guard, m[3], groups))
    return params, code, labels


class Memory:
    def __init__(self):
        self.arrays = []  # (name, first address, numpy array)
        self.log = []  # (thread, "ld" or "st", array, first element, elements, instruction)

    def add(self, name, address, array):
        self.arrays.append((name, address, array))

    def find(self, address, count):
        for name, start, array in self.arrays:
            i = (address - start) // 4
            if 0 <= i and i + count <= len(array):
                assert (address - start) % 4 == 0
                return name, array, int(i)
        raise IndexError(f"access outside every array: {address:#x}")


def run_block(program, args, memory, block, threads):
    """Runs one block. args: one int per kernel parameter, in order."""
    params, code, labels = program
    args = dict(zip(params, args))
    regs = {"%tid.x": np.arange(threads, dtype=np.uint32), "%ntid.x": np.full(threads, threads, np.uint32),
            "%ctaid.x": np.full(threads, block, np.uint32)}
    pc = np.zeros(threads, int)

    def read(x, t):
        if x in regs:
            # Registers hold bits: to or from float32 they are read as they are.
            as_is = t == np.float32 or regs[x].dtype == np.float32
            return regs[x].view(t) if as_is else regs[x].astype(t)
        return np.full(threads, int(x, 0)).astype(t)

    for at, (guard, op, x) in enumerate(code):
        live = pc == at  # a thread that branched ahead waits there
        pc[live] += 1
        if guard:
            live &= regs[guard[0]] == guard[1]
        name, *mods = op.split(".")
        t = TYPES.get(mods[-1]) if mods else None

        def write(reg, value):
            old = regs.get(reg)
            keep = value if old is None else read(reg, value.dtype)
            regs[reg] = np.where(live, value, keep)

        if op.startswith("ld.param"):
            write(x[0], np.full(threads, args[x[1].strip("[]")]).astype(t))
        elif name in ("mov", "cvta"):
            write(x[0], read(x[1], t))
        elif name == "add":
            write(x[0], read(x[1], t) + read(x[2], t))
        elif name == "shl":
            write(x[0], read(x[1], np.uint32) << read(x[2], np.uint32))
        elif name in ("and", "or"):
            f = np.bitwise_and if name == "and" else np.bitwise_or
            write(x[0], f(read(x[1], t), read(x[2], t)))
        elif op == "mul.wide.s32":
            write(x[0], read(x[1], np.int32).astype(np.int64) * read(x[2], np.int32))
        elif op == "mad.lo.s32":
            write(x[0], read(x[1], np.int32) * read(x[2], np.int32) + read(x[3], np.int32))
        elif name == "setp":
            f = {"lt": np.less, "ge": np.greater_equal}[mods[0]]
            write(x[0], f(read(x[1], t), read(x[2], t)))
        elif op.startswith(("ld.global", "st.global")):
            store = name == "st"
            where, what = (x[0], x[1]) if store else (x[1], x[0])
            names = re.findall(r"%\w+", what)
            assert len(names) == (int(mods[1][1:]) if mods[1][0] == "v" else 1)
            base, _, offset = where.strip("[] ").partition("+")
            address = read(base.strip(), np.int64) + int(offset or 0)
            got = np.zeros((len(names), threads), np.uint32)
            for thread in np.flatnonzero(live):
                array_name, array, i = memory.find(int(address[thread]), len(names))
                assert address[thread] % (4 * len(names)) == 0, "misaligned vector access"
                memory.log.append((int(thread), name, array_name, i, len(names), at))
                if store:
                    for k, r in enumerate(names):
                        array[i + k] = regs[r].view(np.float32)[thread]
                else:
                    got[:, thread] = array[i:i + len(names)].view(np.uint32)
            if not store:
                for k, r in enumerate(names):
                    write(r, got[k])
        elif name == "bra":
            assert labels[x[0]] > at, "loops are not supported"
            pc[live] = labels[x[0]]
        elif name == "ret":
            pc[live] = len(code)
        else:
            raise NotImplementedError(op)
