"""Cut the note's excerpts from the pinned sources, or check them.

  python3 excerpts.py make  SRC    write excerpts/ from the files in SRC
  python3 excerpts.py check SRC    compare excerpts/ with the files in SRC
  python3 excerpts.py fetch SRC    download the pinned files into SRC

An excerpt keeps every character of the lines it shows. Only white space may
differ: common indentation is removed and long lines are folded. Lines left
out are counted in a comment where they stood.
"""
import pathlib
import re
import sys
import urllib.request

HERE = pathlib.Path(__file__).parent
OUT = HERE / "excerpts"

REPOS = {
    "ibex": ("lowRISC/ibex", "3250d994", "Apache-2.0",
             "Copyright lowRISC contributors; 2018 ETH Zurich and University of Bologna"),
    "vex": ("SpinalHDL/VexRiscv", "68075606", "MIT", "Copyright (c) 2016 Spinal HDL contributors"),
    "rocket": ("chipsalliance/rocket-chip", "55bcad0f59436de98ea510334121de8546b9e9d7",
               "Apache-2.0 and BSD-3-Clause", "See LICENSE.SiFive and LICENSE.Berkeley for license details"),
    "cva6": ("openhwgroup/cva6", "e4184b665b7c777224688e8973167c8c5842762a", "Solderpad Hardware License 2.0",
             "Copyright 2018 - 2019 ETH Zurich and University of Bologna; 2023 Thales; 2024 PlanV Technologies"),
    "boom": ("riscv-boom/riscv-boom", "97bf5363d814c460d4e8a3925bb5c08b9e0275e9", "BSD-3-Clause",
             "Copyright (c) The Regents of the University of California. See LICENSE and LICENSE.SiFive"),
    "xs": ("OpenXiangShan/XiangShan", "4ce2f88a", "Mulan PSL v2",
           "Copyright (c) 2020-2021 Institute of Computing Technology, Chinese Academy of Sciences; Peng Cheng Laboratory"),
    "serv": ("olofk/serv", "1.3.0", "ISC", "Copyright 2019, Olof Kindgren"),
}

# Files whose header differs from the rest of their repository's.
HEADER = {"cva6-frontend.sv": ("Solderpad Hardware License 0.51", "Copyright 2018 ETH Zurich and University of Bologna")}
# Excerpts whose parts come from different blocks: each part starts at the margin.
FLAT = {"ibex-adder.sv"}
# The most a line is indented, where the source aligns under a long call.
CAP = {"boom-branch.scala": 6}

# name: (repository, path, [first-last, ...], folds). A fold (text, indent) breaks
# the line before that text and indents what follows.
EXCERPTS = {
    "vex-src.scala": ("vex", "src/main/scala/vexriscv/plugin/SrcPlugin.scala",
                      ["45-45", "50-52", "58-58", "63-63", "68-69", "81-81"], [
        (".asBits.addAttribute", 2), (".asBits.addAttribute", 2), ("input(SRC_USE_SUB_LESS) ?", 2),
        ("(input(SRC1).asSInt", 2), ("Mux(input(SRC_USE_SUB_LESS), ~", 3),
        ("~input(SRC2), input(SRC2)", 5),
        ("Mux(input(SRC_USE_SUB_LESS), S(1", 3), ("S(1, 32 bits)", 5)]),
    "ibex-adder.sv": ("ibex", "rtl/ibex_alu.sv", ["90-90", "95-95", "99-100", "105-107"], [
        ("$unsigned(adder_in_a)", 2)]),
    "ibex-compare.sv": ("ibex", "rtl/ibex_alu.sv", ["136-142"], []),
    "ibex-target.sv": ("ibex", "rtl/ibex_ex_block.sv", ["94-94", "98-98", "101-102", "109-110"], [
        ("bt_a_operand_i + ", 2)]),
    "rocket-codes.scala": ("rocket", "src/main/scala/rocket/ALU.scala",
                           ["15-15", "17-17", "25-27", "36-36", "58-58"], []),
    "rocket-alu.scala": ("rocket", "src/main/scala/rocket/ALU.scala", ["86-96"], [
        ("Mux(cmpEq(io.fn)", 2)]),
    "cva6-reset.sv": ("cva6", "core/frontend/bht.sv", ["105-125"], []),
    "cva6-frontend.sv": ("cva6", "core/frontend/frontend.sv", ["270-272", "274-277", "279-279"], [
        ("rvi_branch[i] & ", 2), ("rvi_branch[i] & ", 2)]),
    "boom-branch.scala": ("boom", "src/main/scala/v3/exu/execution-units/functional-unit.scala",
                          ["327-327", "342-347", "349-350", "355-355", "359-359", "373-373", "377-383"], []),
    "boom-maptable.scala": ("boom", "src/main/scala/v3/exu/rename/rename-maptable.scala",
                            ["70-71", "97-109"], [
        ("RegInit(VecInit", 2), ("Reg(Vec(maxBrCount", 2)]),
    "xs-snapshot.scala": ("xs", "src/main/scala/xiangshan/backend/rename/Rename.scala",
                          ["779-779", "781-783"], [
        ("GatedValidRegNext(", 2), ("distanceBetween(", 4), (">= sameSnptDistance", 4), ("|| !io.snptLastEnq", 4),
        ("if (EnableRenameSnapshot)", 2), ("notInSameSnpt && ", 4), ("io.in.head.bits.firstUop else", 4),
        ("out.bits.snapshot := ", 2), ("FuType.isJump(", 4)]),
    "serv-alu.v": ("serv", "rtl/serv_alu.v", ["28-45", "73-79"], []),
}


def local(src, repo, path):
    return pathlib.Path(src) / repo / path


def url(repo, path):
    name, sha, *_ = REPOS[repo]
    return f"https://raw.githubusercontent.com/{name}/{sha}/{path}"


def squeeze(text):
    return re.sub(r"\s+", "", text)


def make(src):
    OUT.mkdir(exist_ok=True)
    for name, (repo, path, parts, folds) in EXCERPTS.items():
        source = local(src, repo, path).read_text().expandtabs(8).split("\n")
        full, sha, licence, holder = REPOS[repo]
        licence, holder = HEADER.get(name, (licence, holder))
        spans = [tuple(map(int, p.split("-"))) for p in parts]
        lines = [l for a, b in spans for l in source[a - 1:b]]
        body, pos = [], None

        def lead(l):
            return min(len(l) - len(l.lstrip()), CAP.get(name, 99) + margin)

        def common(ls):
            return min(len(l) - len(l.lstrip()) for l in ls if l.strip())

        margin = common(lines)
        todo = list(folds)
        for a, b in spans:
            if name in FLAT:
                margin = common(source[a - 1:b])
            if pos and a > pos + 1:
                n = a - pos - 1
                closes = source[a - 1].strip().startswith(("}", ")", "end"))
                pad = " " * (lead(source[pos - 1] if closes else source[a - 1]) - margin)
                body.append(f"{pad}// [{n} line{'s' * (n > 1)} left out]")
            for l in source[a - 1:b]:
                l = " " * (lead(l) - margin) + l.strip()
                base = len(l) - len(l.lstrip())
                while todo and todo[0][0] in l and not l.strip().startswith(todo[0][0]):
                    text, more = todo.pop(0)
                    i = l.index(text)
                    body.append(l[:i].rstrip())
                    l = " " * (base + more) + l[i:]
                body.append(l)
            pos = b
        assert not todo, (name, todo)
        head = [f"// {holder}", f"// {licence}", f"// {full} at {sha}",
                f"// {path}, lines {', '.join(parts)}", ""]
        (OUT / name).write_text("\n".join(head + body) + "\n")


def check(src):
    bad = 0
    for name, (repo, path, parts, _) in EXCERPTS.items():
        source = local(src, repo, path).read_text().split("\n")
        text = (OUT / name).read_text().split("\n\n", 1)
        assert REPOS[repo][1] in text[0] and HEADER.get(name, REPOS[repo][2:])[0] in text[0], name
        assert f"lines {', '.join(parts)}" in text[0], name
        first, last = int(parts[0].split("-")[0]), int(parts[-1].split("-")[1])
        pos, ok = first, True
        # split() with one group: text, count, text, count, ...
        pieces = re.split(r"^ *// \[(\d+) lines? left out\]$", text[1], flags=re.M)
        for i, piece in enumerate(pieces):
            if i % 2:
                pos += int(piece)
                continue
            want, got = squeeze(piece), ""
            ok &= bool(source[pos - 1].strip())  # a wrong count can land on a blank line
            while len(got) < len(want):
                got += squeeze(source[pos - 1])
                pos += 1
            ok &= got == want
        ok &= pos == last + 1
        bad += not ok
        long = max(map(len, text[1].split("\n")))
        print(f"{'same' if ok else 'DIFFERENT':9} {name:22} widest {long}")
    return bad


def fetch(src):
    for repo, path in {(r, p) for r, p, *_ in EXCERPTS.values()} | {
        # not printed, but the test benches need them
        ("ibex", "rtl/ibex_pkg.sv"),
        ("cva6", "core/include/config_pkg.sv"), ("cva6", "core/include/riscv_pkg.sv"),
        ("cva6", "core/include/ariane_pkg.sv"),
        ("cva6", "core/include/cv64a6_imafdc_sv39_config_pkg.sv")}:
        to = local(src, repo, path)
        if not to.exists():
            to.parent.mkdir(parents=True, exist_ok=True)
            with urllib.request.urlopen(url(repo, path), timeout=60) as r:
                to.write_bytes(r.read())


if __name__ == "__main__":
    sys.exit({"make": make, "check": check, "fetch": fetch}[sys.argv[1]](sys.argv[2]))
