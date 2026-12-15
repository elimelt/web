#!/usr/bin/env python3
"""Pre-copy live migration of a TCG guest between two local QEMU processes.
usage: run_mig.py RATE BW_MiB DOWNTIME_MS AUTOCONV SEED OUTJSONL [PATTERN]"""
import subprocess, sys, time, json, os, tempfile
sys.path.insert(0, os.path.dirname(__file__)); from qmp import QMP
rate, bw, dt, ac, seed, out = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]=='1', int(sys.argv[5]), sys.argv[6]
pat = sys.argv[7] if len(sys.argv)>7 else 'rand'
G='/home/claude/vexp/guest'; K='/home/claude/vexp/dl/img/boot/vmlinuz-6.8.0-155-generic'
d=tempfile.mkdtemp(prefix='mig'); port=40000+os.getpid()%20000
base=['qemu-system-x86_64','-accel','tcg','-cpu','qemu64','-m','1024','-smp','1','-kernel',K,'-initrd',G+'/initrd.gz','-display','none','-no-reboot']
app=f'console=ttyS0 quiet work=dirty,256,{rate},{pat}'
src=subprocess.Popen(base+['-append',app,'-serial',f'file:{d}/src.log','-qmp',f'unix:{d}/src.sock,server=on,wait=off'])
dst=subprocess.Popen(base+['-append',app,'-serial',f'file:{d}/dst.log','-qmp',f'unix:{d}/dst.sock,server=on,wait=off','-incoming',f'tcp:127.0.0.1:{port}'])
rec={'rate':rate,'bw_mib':bw,'downtime_ms':dt,'autoconverge':ac,'seed':seed,'pattern':pat}
try:
    t0=time.time()
    while not os.path.exists(f'{d}/src.log') or 'pages ready' not in open(f'{d}/src.log',errors='ignore').read():
        if time.time()-t0>240: raise RuntimeError('boot timeout')
        time.sleep(1)
    time.sleep(8+seed%3)  # let the dirtier reach steady state
    q=QMP(f'{d}/src.sock'); QMP(f'{d}/dst.sock')
    if ac: q.cmd('migrate-set-capabilities',capabilities=[{'capability':'auto-converge','state':True}])
    q.cmd('migrate-set-parameters',**{'max-bandwidth':bw<<20,'downtime-limit':dt})
    q.cmd('migrate',uri=f'tcp:127.0.0.1:{port}')
    traj=[]; ts=time.time()
    while True:
        m=q.cmd('query-migrate'); st=m.get('status'); ram=m.get('ram',{})
        traj.append([round(time.time()-ts,2),ram.get('remaining'),ram.get('dirty-sync-count'),ram.get('dirty-pages-rate'),m.get('cpu-throttle-percentage',0),ram.get('transferred')])
        if st in ('completed','failed'): break
        if time.time()-ts>150:
            q.cmd('migrate_cancel'); st='timeout'; time.sleep(1); m=q.cmd('query-migrate'); ram=m.get('ram',{}); break
        time.sleep(0.25)
    rec.update(status=st,total_ms=m.get('total-time'),downtime_ms_meas=m.get('downtime'),setup_ms=m.get('setup-time'),
               transferred=ram.get('transferred'),normal=ram.get('normal'),duplicate=ram.get('duplicate'),
               syncs=ram.get('dirty-sync-count'),mbps=ram.get('mbps'),dirty_rate_meas=ram.get('dirty-pages-rate'),
               throttle=m.get('cpu-throttle-percentage',0),traj=traj)
    if st=='completed':
        time.sleep(3); rec['dst_alive']= 'dirty' not in '' and dst.poll() is None
except Exception as e:
    rec['error']=repr(e)
finally:
    for p in (src,dst): p.kill()
    open(out,'a').write(json.dumps(rec)+'\n')
    print(rec.get('status'),rec.get('syncs'),rec.get('total_ms'),rec.get('downtime_ms_meas'),rec.get('error',''))
