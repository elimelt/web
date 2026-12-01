# Convert a lackey --trace-mem log to binary: <out>.addr (uint64), <out>.op (uint8: 0=L 1=S 2=M), <out>.size (uint8).
# Optional: --between ADDR keeps only accesses strictly between the first two loads of ADDR,
#           --ranges lo:hi,... keeps only accesses with lo <= addr < hi.
import sys, array
src, out = sys.argv[1], sys.argv[2]
between = None; ranges = None
args = sys.argv[3:]
for i, a in enumerate(args):
    if a == '--between': between = int(args[i+1], 16)
    if a == '--ranges': ranges = [tuple(int(x, 16) for x in r.split(':')) for r in args[i+1].split(',')]
A = array.array('Q'); O = array.array('B'); Z = array.array('B')
opmap = {'L': 0, 'S': 1, 'M': 2}
seen = 0
with open(src) as f:
    for line in f:
        if len(line) < 3 or line[0] != ' ' or line[1] not in opmap: continue
        a, sz = line[3:].split(',')
        a = int(a, 16)
        if between is not None:
            if a == between and line[1] == 'L':
                seen += 1
                continue
            if seen != 1: continue
        if ranges is not None and not any(lo <= a < hi for lo, hi in ranges): continue
        A.append(a); O.append(opmap[line[1]]); Z.append(int(sz))
for ext, arr in (('addr', A), ('op', O), ('size', Z)):
    with open(f'{out}.{ext}', 'wb') as g: arr.tofile(g)
print(out, len(A))
