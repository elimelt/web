"""Copy verifier logs, replacing kernel addresses (the 64-bit immediates of the
ld_imm64 instructions, opcode 0x18, that load map pointers) with <map address> so the logs carry no addresses of the test machine.
Usage: python3 mask_logs.py SRC_DIR DST_DIR   (writes NAME.txt for each NAME.log)"""
import os, re, sys
src, dst = sys.argv[1], sys.argv[2]
os.makedirs(dst, exist_ok=True)
for name in sorted(os.listdir(src)):
    if name.endswith(".log"):
        text = open(os.path.join(src, name)).read()
        open(os.path.join(dst, name[:-4] + ".txt"), "w").write(re.sub(r"(\(18\) r\d+ = )0x[0-9a-f]{16}", r"\1<map address>", text))
