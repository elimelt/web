import random,sys
r=random.Random(int(sys.argv[2])); n=int(sys.argv[1])
def adj(): return 0 if r.random()<.5 else r.randrange(-10,11)*100
for i in range(n):
    s=r.randrange(1,20)*10; h=r.randrange(1,min(11,(240-s)//10+1))*10
    print(i, r.choice("own shm map disk pipe".split()), s, adj(), h, adj(), adj(), int(r.random()<.2))
