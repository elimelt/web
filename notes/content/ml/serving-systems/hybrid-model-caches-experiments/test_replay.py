"""The shared-memory replay against a slow copy built on an OrderedDict: 150 random
workloads of six conversations that grow and sometimes fork, with vLLM's rule for old
turns off and on.
"""
import numpy as np
from collections import OrderedDict
from replay import shared_lru
rng=np.random.default_rng(0)
def ref(prompts,size,D,cap,cost,sup):
    q=OrderedDict(); tip={}; hits=[]; room=cap; moves=0
    for p in prompts:
        top=len(p)-1;k=0
        while k<top and p[k] in q:k+=1
        h=k
        while h and (p[h-1]+D) not in q:h-=1
        hits.append(h)
        for j in range(len(p),0,-1):
            x=p[j-1]; ys=[x+D,x] if (j==h or (j==k and k>h) or (j==top and top>h)) else [x]
            for y in ys:
                if y in q:q.move_to_end(y)
                else:q[y]=1;room-=cost if y>=D else size
        if sup:
            hit=p[h-1] if h else None; jn=p[k-1] if k>h else None; now=p[top-1] if top>h else None
            if jn is not None: tip.pop(jn,None)
            if now is not None and now!=jn:
                if hit is None or hit not in tip: tip[now]=None
                elif tip[hit]=='F': tip.pop(hit);tip[now]=None
                else:
                    prev=tip[hit];tip[hit]='F';tip[now]=hit
                    if prev is not None and prev in tip:
                        tip.pop(prev)
                        if prev+D in q:q.move_to_end(prev+D,last=False);moves+=1
        while room<0:
            y,_=q.popitem(last=False);room+=cost if y>=D else size
    return hits,moves
gain=mv=0
for t in range(150):
    ids={};conv=[[c] for c in range(6)];prompts=[]
    for _ in range(150):
        c=rng.integers(6)
        if rng.random()<.1: conv[c]=conv[c][:rng.integers(1,len(conv[c])+1)]
        conv[c]=conv[c]+[int(rng.integers(1000,10**9)) for _ in range(rng.integers(1,4))]
        out=[];h=()
        for w in conv[c]:
            h=hash((h,w));out.append(ids.setdefault(h,len(ids)))
        prompts.append(out)
    D=len(ids);B=np.array(sum(prompts,[]));S=np.r_[0,np.cumsum([len(p) for p in prompts])];I=np.array([len(p)*16 for p in prompts])
    cap=int(rng.integers(60,300))*16
    r=[]
    for sup in(False,True):
        want,m=ref(prompts,16,D,cap,100,sup);got=shared_lru(B,S,I,16,D,1,1,0,cap,100,True,sup)[0]
        assert list(got)==want,(t,sup);r.append(sum(want))
    gain+=r[1]-r[0];mv+=m
print("agree; moves",mv,"extra blocks reused",gain)
