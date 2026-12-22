"""Co-occurrence statistics of the whole goodbooks-10k ratings file, with the
same session rule as make_sessions.py: total map records, and the most
frequent pairs. Output: full_file_pairs.txt.

  python3 full_file_pairs.py ratings.csv > full_file_pairs.txt
"""
import numpy as np, sys
a=np.loadtxt(sys.argv[1],delimiter=',',skiprows=1,dtype=np.int32)
u=a[:,0]; brk=np.flatnonzero(np.diff(u)!=0)+1; starts=np.r_[0,brk]; ends=np.r_[brk,len(u)]
lens=ends-starts
print('sessions',len(lens),'multi',(lens>=2).sum(),'total pairs (no dedupe)',int((lens*(lens-1)//2).sum()))
keys=[]
for s,e in zip(starts[lens>=2],ends[lens>=2]):
    b=np.unique(a[s:e,1]).astype(np.int64)
    i,j=np.triu_indices(len(b),1)
    keys.append(b[i]*10001+b[j])
k=np.concatenate(keys); print('records',len(k))
v,c=np.unique(k,return_counts=True); o=np.argsort(-c)[:5]
print([(int(v[x]//10001),int(v[x]%10001),int(c[x])) for x in o], 'distinct',len(v))
print('total/top',len(k)/c[o[0]])
