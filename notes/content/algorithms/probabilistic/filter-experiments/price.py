"""Bits per key of each filter at a given false-positive rate, from the formulas on the page."""
import math
lg=math.log2
def bloom(e):
    # best integer k: smallest b with rate e
    return min(-k/math.log(1-e**(1/k)) for k in range(1,60))
def cuckoo(e,a=.95,c=lg(8*.95)): return (lg(1/e)+c)/a
def qf(e,a=.9,m=3): return (lg(1/e)+lg(a)+m)/a
for e in (.05,.03,.01,.0037,1/256,.001,1e-4,2**-16):
    print(f"{e:.6f} bound {lg(1/e):.2f} bloom {bloom(e):.2f} cuckoo {cuckoo(e):.2f} semisort {(lg(1/e)+lg(7.6)-1)/.95:.2f} FanQ+3 {(lg(1/e)+3)/.955:.2f}/+2 {(lg(1/e)+2)/.955:.2f} qf.9 {qf(e):.2f} qf.75 {qf(e,.75):.2f} cqf.95 {qf(e,.95,2.125):.2f} xor {1.23*lg(1/e):.2f} fuse {1.125*lg(1/e):.2f} ribbon {1.07*lg(1/e):.2f}")
def cross(f):
    lo,hi=1e-9,.3
    for _ in range(200):
        m=math.sqrt(lo*hi)
        if f(m)<bloom(m): lo=m
        else: hi=m
    return lo
print('cross semisort, 95% full, 7.6 fingerprints met',cross(lambda e:(lg(1/e)+lg(7.6)-1)/.95))
print('cross cuckoo',cross(cuckoo),'semisort Fan',cross(lambda e:(lg(1/e)+2)/.955),'qf .9',cross(qf),'qf.75',cross(lambda e:qf(e,.75)),'cqf',cross(lambda e:qf(e,.95,2.125)))
# The smallest filter that lets through at most 1%, with whole bits in each fingerprint.
def whole(rate, room): return next((f, rate(f), room(f)) for f in range(1, 40) if rate(f) <= .01)
print('at most 1%: fingerprint bits, rate, bits per key')
for name, rate, room in (
    ('ribbon', lambda f: 2**-f, lambda f: 1.07*f),
    ('fuse', lambda f: 2**-f, lambda f: 1.125*f),
    ('xor', lambda f: 2**-f, lambda f: 1.23*f),
    ('cuckoo, 95% full', lambda f: 8*.95/2**f, lambda f: f/.95),
    ('quotient, 90% full', lambda f: .9/2**f, lambda f: (f+3)/.9),
    ('cuckoo, 5,843,219 keys in 2^23 slots', lambda f: 8*5843219/2**23/2**f, lambda f: f*2**23/5843219),
): print(f'  {name}: {whole(rate, room)[0]} {whole(rate, room)[1]:.3%} {whole(rate, room)[2]:.2f}')
print(f'  Bloom: 1% {bloom(.01):.2f}')
