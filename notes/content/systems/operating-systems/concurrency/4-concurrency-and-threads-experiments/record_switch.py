# Steps through one call of swap(), from thread a to thread b, and writes the
# registers and both stacks after every instruction.
#   gcc -O1 -fno-inline -fcf-protection=none -g -o count count.c swap.S
#   gdb -q -batch -x record_switch.py ./count
import json
import gdb

REGS = ["rbp", "rbx", "r12", "r13", "r14", "r15"]
reg = lambda name: int(gdb.parse_and_eval(f"${name}")) & (1 << 64) - 1
word = lambda at: int(gdb.parse_and_eval(f"*(unsigned long *){at:#x}"))


def symbol(value):
    text = gdb.execute(f"info symbol {value:#x}", to_string=True)
    return text.split(" in section")[0] if ".text" in text else None


gdb.execute("break swap")
gdb.execute("run > /dev/null")
gdb.execute("ignore 1 3")  # main, a, b, main have switched once each
gdb.execute("continue")

a_top, b_low = reg("rsp") + 16, reg("rsi")
a = [a_top - 8 * i for i in range(9)]
b = [b_low + 8 * (8 - i) for i in range(9)]
states = []
while True:
    here = gdb.selected_frame().name()
    states.append({
        "in": here,
        "rsp": reg("rsp"),
        "regs": {r: reg(r) for r in REGS},
        "a": [word(at) for at in a],
        "b": [word(at) for at in b],
    })
    if here != "swap":
        break
    gdb.execute("stepi", to_string=True)

seen = {w for s in states for w in s["a"][:3] + s["b"][:3]}
text = lambda at: gdb.parse_and_eval(f"(char *){at:#x}").string()
json.dump({
    "rows": {"a": a, "b": b},
    "states": states,
    "symbols": {str(w): symbol(w) for w in seen if symbol(w)},
    "strings": {str(s["regs"][r]): text(s["regs"][r]) for s in states for r in ("rbp", "r12")},
}, open("switch.json", "w"), indent=None, separators=(",", ":"))
gdb.execute("kill")
