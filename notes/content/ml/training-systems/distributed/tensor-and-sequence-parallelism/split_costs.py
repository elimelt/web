# Cheapest sequence of conversions for Z=GeLU(XA)B with X copied and Z needed as a copy. States: R copy, S column slice, Rw row... units of bsh*(t-1)/t; 4h tensors cost x4
import itertools
# conversions on a tensor of width w: P->R 2w (AllReduce), P->S w (ReduceScatter on last dim), S->R w (AllGather), R->S 0
conv={('P','R'):2,('P','S'):1,('S','R'):1,('R','S'):0,('R','R'):0,('S','S'):0,('P','P'):0}
def mat(state,cut): # needs input state -> output state
    return {'col':('R','S'),'row':('S','P')}[cut]
for A,B in itertools.product(['col','row'],repeat=2):
    best=None
    inA,outA=mat(None,A); inB,outB=mat(None,B)
    c0=conv[('R',inA)]
    for g in 'RS': # state at GeLU: must not be P
        if (outA,g) not in conv: continue
        if (g,inB) not in conv: continue
        n=[(outA,g,4),(g,inB,4),(outB,'R',1)]
        cost=c0+sum(conv[(a,b)]*w for a,b,w in n); calls=sum(conv[(a,b)]>0 for a,b,_ in n)
        if best is None or cost<best[0]: best=(cost,calls,[(a+'->'+b,conv[(a,b)]*w) for a,b,w in n if a!=b])
    print('A by',A,'B by',B,best)
