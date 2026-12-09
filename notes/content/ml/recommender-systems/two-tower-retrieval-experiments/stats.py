import numpy as np, sys
a = np.loadtxt(sys.argv[1], delimiter=",", skiprows=1, dtype=np.int32)
u,i,r = a[:,0]-1, a[:,1]-1, a[:,2]
print("ratings", len(a), "users", u.max()+1, "items", i.max()+1)
pos = r>=4
print("positives", pos.sum())
c = np.bincount(i[pos], minlength=i.max()+1)
cs = np.sort(c)[::-1]; cum = np.cumsum(cs)/cs.sum()
for f in [0.01,0.1,0.2,0.5]:
    k=int(f*len(cs)); print(f"top {f:.0%} items hold {cum[k-1]:.3f} of positives")
print("max/median count", cs[0], np.median(cs), cs[-1])
print("items for 1/3, 2/3 of positives", np.searchsorted(cum,1/3)+1, np.searchsorted(cum,2/3)+1)
