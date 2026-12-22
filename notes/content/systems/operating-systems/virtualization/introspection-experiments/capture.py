#!/usr/bin/env python3
"""Boot a TCG guest, pause it, read vCPU registers and dump guest-physical memory over QMP.
Also time single-word and single-page reads through the monitor (the path a QMP-based VMI tool uses)."""
import subprocess, time, os, json, sys, re, statistics
sys.path.insert(0,'/home/claude/vexp/mig'); from qmp import QMP
out=sys.argv[1]; os.makedirs(out,exist_ok=True)
G='/home/claude/vexp/guest'; K='/home/claude/vexp/dl/img/boot/vmlinuz-6.8.0-155-generic'
p=subprocess.Popen(['qemu-system-x86_64','-accel','tcg','-cpu','max','-m','512','-smp','1','-kernel',K,'-initrd',G+'/initrd.gz',
  '-append','console=ttyS0 quiet work=vmi','-display','none','-serial',f'file:{out}/serial.log','-qmp',f'unix:{out}/q.sock,server=on,wait=off','-no-reboot'])
try:
    t0=time.time()
    while not os.path.exists(f'{out}/serial.log') or 'READY' not in open(f'{out}/serial.log',errors='ignore').read():
        time.sleep(1); assert time.time()-t0<300
    time.sleep(2)
    q=QMP(f'{out}/q.sock')
    # live read latency through the monitor, guest running
    lat_word=[]; lat_page=[]
    for i in range(200):
        a=0x100000+ (i*4096)
        t=time.perf_counter(); q.hmp(f'xp /1gx {a:#x}'); lat_word.append(time.perf_counter()-t)
    for i in range(200):
        a=0x100000+ (i*4096)
        t=time.perf_counter(); q.cmd('pmemsave',val=a,size=4096,filename=f'{out}/pg.bin'); lat_page.append(time.perf_counter()-t)
    q.cmd('stop')
    regs=q.hmp('info registers')
    t=time.perf_counter(); q.cmd('pmemsave',val=0,size=512<<20,filename=f'{out}/mem.raw'); tdump=time.perf_counter()-t
    q.cmd('cont')
    json.dump({'regs':regs,'lat_word_s':lat_word,'lat_page_s':lat_page,'dump_512MiB_s':tdump},open(f'{out}/capture.json','w'))
    print('word median us',statistics.median(lat_word)*1e6,'page median us',statistics.median(lat_page)*1e6,'dump s',tdump)
finally:
    p.kill()
