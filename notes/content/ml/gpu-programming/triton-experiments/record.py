"""Compiles the two kernels of the note and records what each thread does.

    python3 record.py > compiled.json       (no GPU needed; see run.sh)

For every setting the PTX is run on the CPU (ptx_run.py) and must give a + b,
touch nothing outside the arrays and store each element once. The counts are
from the H100 machine code (SASS).
"""
import json
import re
import subprocess
import tempfile
from importlib.metadata import version
from pathlib import Path

import numpy as np
import torch
from triton._C.libtriton import native_specialize_impl
from triton.backends.compiler import BaseBackend, GPUTarget
from triton.compiler import ASTSource, compile as compile_triton

import ptx_run
from add import add_kernel

HERE = Path(__file__).parent
# What a real call passes. Tensors from the CUDA allocator start on a multiple
# of 512 bytes, and a[1:-15] starts 4 bytes later. add() makes a fresh c.
CALLS = {
    "even": {"offsets": (0, 0, 0), "n": 100_000_000},
    "odd": {"offsets": (0, 0, 0), "n": 100_000_001},
    "slice": {"offsets": (1, 1, 0), "n": 99_999_984},
}


class At:
    """A tensor at a given address, as the launcher sees one."""
    dtype = torch.float32

    def __init__(self, address):
        self.address = address

    def data_ptr(self):
        return self.address


def specialize(args):
    """What the launcher tells the compiler about the arguments."""
    types, facts = {}, {}
    for i, (name, arg) in enumerate(zip(("a", "b", "c", "n"), args)):
        types[name], fact = native_specialize_impl(BaseBackend, arg, False, True, True)
        if fact == "D":
            facts[(i,)] = [["tt.divisibility", 16]]
        else:
            assert not fact
    return types, facts


def disassemble(cubin):
    with tempfile.NamedTemporaryFile(suffix=".cubin") as f:
        f.write(cubin)
        f.flush()
        text = subprocess.run(["nvdisasm", "-c", f.name], check=True, capture_output=True, text=True).stdout
    code = re.findall(r"/\*[0-9a-f]{4,}\*/\s+(?:@(!?U?P\w+)\s+)?([A-Z][\w.]*)([^;]*);", text)
    end = max(i for i, (_, op, _) in enumerate(code) if op == "EXIT")
    return code[:end + 1]


def registers(cubin):
    """The register count that ptxas wrote into the binary (EIATTR_REGCOUNT)."""
    counts = {m[1][0] for m in re.finditer(rb"\x04\x2f\x08\x00..\0\0(.)\0\0\0", cubin, re.S)}
    assert len(counts) == 1
    return counts.pop()


def count(cubin):
    code = disassemble(cubin)
    ops = [op for _, op, _ in code]
    width = lambda op: {"64": 8, "128": 16}.get(op.split(".")[-1], 4)
    loads = [i for i, op in enumerate(ops) if op.startswith("LDG")]
    first_add = next(i for i, op in enumerate(ops) if op.startswith("FADD"))
    named = max(int(r) for _, _, rest in code for r in re.findall(r"\bR(\d+)\b", rest))
    assert named < registers(cubin) <= 255
    return {
        "loads": len(loads),
        "load_bytes": width(ops[loads[0]]),
        "loads_before_add": sum(i < first_add for i in loads),
        "stores": sum(op.startswith("STG") for op in ops),
        "adds": sum(op.startswith("FADD") for op in ops),
        "mask_tests": sum(op.startswith("ISETP.GE") for op in ops),
        "spills": sum(op.startswith("STL") for op in ops),
        "instructions": len(ops),
        "registers": registers(cubin),
    }


def run(ptx, threads, block_size, n, offsets=(0, 0, 0)):
    """Runs every block on arrays of n elements and checks the result."""
    program = ptx_run.parse(ptx)
    rng = np.random.default_rng(0)
    a, b = rng.random(n, np.float32), rng.random(n, np.float32)
    c = np.full(n, np.nan, np.float32)
    starts = [(1 + k) * (1 << 24) + 4 * offsets[k] for k in range(3)]
    memory = ptx_run.Memory()
    for name, start, array in zip("abc", starts, (a, b, c)):
        memory.add(name, start, array)
    blocks = -(-n // block_size)
    per_block = []
    for block in range(blocks):
        memory.log = []
        ptx_run.run_block(program, (*starts, n, 0, 0), memory, block, threads)
        per_block.append(memory.log)
    assert np.array_equal(c, a + b)
    stored = sorted(i + k for log in per_block for _, op, _, i, w, _ in log if op == "st" for k in range(w))
    assert stored == list(range(n))
    return per_block


def elements(log, thread):
    """The elements of a that one thread loads, in order."""
    return [i + k for t, op, array, i, w, _ in log if t == thread and op == "ld" and array == "a" for k in range(w)]


def triton_settings():
    out = []
    for call, how in CALLS.items():
        base = 0x7F0000000200
        args = [At(base + (k << 32) + 4 * how["offsets"][k]) for k in range(3)] + [how["n"]]
        types, facts = specialize(args)
        for num_warps in (1, 2, 4):
            for block_size in (128, 256, 512, 1024, 2048, 4096, 8192):
                source = ASTSource(add_kernel, types, {"BLOCK_SIZE": block_size}, facts)
                kernel = compile_triton(source, target=GPUTarget("cuda", 90, 32), options={"num_warps": num_warps})
                threads = 32 * num_warps
                # Small arrays that give the compiler the same facts as the
                # real ones, and a last block that is mostly past the end.
                small = {"even": 2 * block_size + 64, "odd": 2 * block_size + 65, "slice": 2 * block_size + 64}[call]
                assert (small % 16 == 0) == (call != "odd")
                logs = run(kernel.asm["ptx"], threads, block_size, small, how["offsets"])
                shares = [elements(logs[0], t) for t in range(threads)]
                assert sorted(sum(shares, [])) == list(range(block_size))
                # Neighbours that a thread keeps together.
                together = next((k for k in range(1, len(shares[0])) if shares[0][k] != k), len(shares[0]))
                rule = [[e for e in range(block_size) if e // together % threads == t] for t in range(threads)]
                assert shares == rule
                layout = re.search(r"sizePerThread = \[(\d+)\]", kernel.asm["ttgir"])
                assert int(layout[1]) == together
                out.append({"call": call, "num_warps": num_warps, "block_size": block_size, "together": together,
                            "thread5": shares[5], **count(kernel.asm["cubin"])})
                if (call, num_warps, block_size) == ("even", 4, 1024):
                    (HERE / "add_1024.ptx").write_text(strip(kernel.asm["ptx"]))
                    (HERE / "add_1024.sass").write_text(listing(disassemble(kernel.asm["cubin"])))
    return out


def strip(ptx):
    """The kernel without debug lines and comments."""
    lines = [re.sub(r"\s*//.*", "", x).rstrip() for x in ptx[:ptx.index("\n}\n") + 3].split("\n")]
    return "\n".join(x for x in lines if x and not x.strip().startswith((".loc", "$L__tmp", "$L__func"))) + "\n"


def listing(code):
    return "\n".join(f"{'@' + g if g else '':5}{op}{rest.rstrip()}" for g, op, rest in code) + "\n"


def cuda():
    with tempfile.TemporaryDirectory() as d:
        ptx, cubin = Path(d) / "a.ptx", Path(d) / "a.cubin"
        subprocess.run(["nvcc", "-arch=sm_90", "-ptx", HERE / "addition.cu", "-o", ptx], check=True)
        subprocess.run(["nvcc", "-arch=sm_90", "-cubin", HERE / "addition.cu", "-o", cubin], check=True)
        # The whole program, host side included.
        subprocess.run(["nvcc", HERE / "addition.cu", "-o", Path(d) / "addition"], check=True)
        logs = run(ptx.read_text(), 256, 256, 1000)
        assert [elements(log, 5) for log in logs] == [[5], [261], [517], [773]]
        # In the last block, threads from 1000 - 768 = 232 on do nothing.
        assert {t for t, *_ in logs[3]} == set(range(232))
        (HERE / "addition.sass").write_text(listing(disassemble(cubin.read_bytes())))
        return {"block_size": 256, "thread5": [5], **count(cubin.read_bytes())}


if __name__ == "__main__":
    result = {
        "versions": {p: version(p) for p in ("triton", "nvidia-cuda-nvcc", "nvidia-cuda-nvdisasm")},
        "target": "sm_90",
        "cuda": cuda(),
        "triton": triton_settings(),
    }
    rows = ",\n".join("  " + json.dumps(r) for r in result.pop("triton"))
    head = json.dumps(result, indent=1)[:-2]
    print(f'{head},\n "triton": [\n{rows}\n ]\n}}')
