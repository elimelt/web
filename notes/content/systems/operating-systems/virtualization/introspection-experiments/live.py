#!/usr/bin/env python3
"""Walk a running guest's task list through QEMU's monitor, one physical read at a time,
while the guest forks and reaps short-lived processes. Compare walks taken with the guest
running against walks taken with the guest paused.  usage: live.py OUTDIR SYSTEM.MAP NWALKS"""
import subprocess, time, os, json, sys, re
sys.path.insert(0,'/home/claude/vexp/mig'); from qmp import QMP
out, sysmap, N = sys.argv[1], sys.argv[2], int(sys.argv[3]); DELAY=float(sys.argv[4]) if len(sys.argv)>4 else 0; os.makedirs(out, exist_ok=True)
G='/home/claude/vexp/guest'; K='/home/claude/vexp/dl/img/boot/vmlinuz-6.8.0-155-generic'
sym={l.split()[2]:int(l.split()[0],16) for l in open(sysmap)}
OFF=dict(tasks=2280, pid=2488, comm=3032)
p=subprocess.Popen(['qemu-system-x86_64','-accel','tcg','-cpu','max','-m','512','-smp','1','-kernel',K,'-initrd',G+'/initrd.gz',
  '-append','console=ttyS0 quiet work=churn','-display','none','-serial',f'file:{out}/serial.log','-qmp',f'unix:{out}/q.sock,server=on,wait=off','-no-reboot'])
PHYS=0x000ffffffffff000
try:
    t0=time.time()
    while not os.path.exists(f'{out}/serial.log') or 'READY' not in open(f'{out}/serial.log',errors='ignore').read():
        time.sleep(1); assert time.time()-t0<300
    time.sleep(3); q=QMP(f'{out}/q.sock'); nreads=[0]
    def rq(pa):
        nreads[0]+=1
        r=q.hmp(f'xp /1gx {pa:#x}'); return int(r.split(':')[1].split()[0],16)
    q.cmd('stop'); regs=q.hmp('info registers'); q.cmd('cont')
    cr3=int(re.search(r'CR3=([0-9a-f]+)',regs).group(1),16)&PHYS&~0x1000
    def translate(va):
        t=cr3
        for sh in (48,39,30,21,12):
            e=rq(t+((va>>sh)&0x1ff)*8)
            if not e&1: return None
            if sh in (30,21) and e&0x80: return (e&PHYS&~((1<<sh)-1))|(va&((1<<sh)-1))
            t=e&PHYS
        return t|(va&0xfff)
    # KASLR shift: banner scan done offline in vmi.py; here find it from the guest's own kallsyms line
    m=re.search(r'([0-9a-f]{16}) D init_task',open(f'{out}/serial.log').read()); init=int(m.group(1),16)
    # direct-map kernel addresses translate the same for the whole run; cache by 2 MiB region
    cache={}
    def v2p(va):
        k=va>>21
        if k not in cache: cache[k]=translate(va&~0x1fffff)
        return None if cache[k] is None else cache[k]+(va&0x1fffff)
    def walk():
        head=init+OFF['tasks']; seen=[]; cur=rq(v2p(head)); steps=0
        while cur!=head and steps<400:
            t=cur-OFF['tasks']; pa=v2p(t)
            if pa is None: return seen,'unmapped'
            pid=rq(pa+OFF['pid'])&0xffffffff
            c=rq(pa+OFF['comm']).to_bytes(8,'little')+rq(pa+OFF['comm']+8).to_bytes(8,'little')
            seen.append((pid,c.split(b'\0')[0].decode(errors='replace')))
            if DELAY and mode_now[0]=='running': time.sleep(DELAY)
            cur=rq(v2p(cur)); steps+=1
        return seen, ('ok' if cur==head else 'no-return')
    res=[]; mode_now=['running']
    for i in range(N):
        for mode in ('running','paused'):
            mode_now[0]=mode; n0=nreads[0]; t=time.perf_counter()
            if mode=='paused': q.cmd('stop')
            seen,st=walk()
            if mode=='paused': q.cmd('cont')
            dt=time.perf_counter()-t
            pids=[s[0] for s in seen]
            res.append(dict(mode=mode,status=st,n=len(seen),dup=len(pids)-len(set(pids)),
                 bad=sum(1 for s in seen if not s[1].isprintable() or s[0]>4194304 or s[0]<=0),
                 reads=nreads[0]-n0,secs=dt,seen=seen))
            print(mode,st,max([x[0] for x in seen] or [0]),len(seen),res[-1]['dup'],res[-1]['bad'],res[-1]['reads'],round(dt,3),flush=True)
    json.dump(res,open(f'{out}/live.json','w'))
finally:
    p.kill()
