# Minimal classic-BPF interpreter for seccomp filters; counts executed instructions.
import struct, sys
def load(path):
    b = open(path, 'rb').read()
    return [struct.unpack('<HBBI', b[i:i+8]) for i in range(0, len(b), 8)]
def run(prog, nr, arch=0xc000003e, args=(0,)*6, ip=0):
    data = struct.pack('<iIQ6Q', nr, arch, ip, *args)
    A = X = 0; pc = 0; n = 0; M = [0]*16
    while True:
        code, jt, jf, k = prog[pc]; n += 1; cls = code & 7
        if cls == 0:  # LD
            if code == 0x20: A = struct.unpack_from('<I', data, k)[0]
            elif code == 0x00: A = k
            elif code == 0x60: A = M[k]
            else: raise ValueError(hex(code))
        elif cls == 1: X = k if code == 0x01 else M[k] if code == 0x61 else (_ for _ in ()).throw(ValueError(hex(code)))
        elif cls == 2: M[k] = A
        elif cls == 3: M[k] = X
        elif cls == 4:
            op = code & 0xf0; src = X if code & 8 else k
            A = {0x00: A+src, 0x10: A-src, 0x20: A*src, 0x50: A & src, 0x40: A | src, 0x60: A << src, 0x70: A >> src, 0xa0: A ^ src}[op] & 0xffffffff
        elif cls == 5:
            op = code & 0xf0; src = X if code & 8 else k
            if op == 0x00: pc += k + 1; continue
            c = {0x10: A == src, 0x20: A > src, 0x30: A >= src, 0x40: (A & src) != 0}[op]
            pc += 1 + (jt if c else jf); continue
        elif cls == 6: return (A if code & 0x10 else k), n
        elif cls == 7: A, X = (X, A)[0], A if code == 0x87 else (A, X)
        pc += 1
if __name__ == '__main__':
    import json
    names = {'read':0,'write':1,'openat':257,'getpid':39,'futex':202,'epoll_wait':232,'personality':135,'clone':56,'mount':165,'ptrace':101,'bpf':321,'keyctl':250,'unshare':272,'io_uring_setup':425}
    for f in ['docker-opt1.bpf','docker-opt2.bpf']:
        p = load(f); print(f, len(p), 'insns')
        for nm, nr in names.items():
            args = (0x0,)+(0,)*5 if nm!='personality' else (0xffffffff,0,0,0,0,0)
            act, n = run(p, nr, args=args)
            print(f'  {nm:15s} {hex(act):12s} {n}')
