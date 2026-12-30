"""Samples the anonymous memory of a program at rest: dump.py NAME CMD...
The program prints READY and waits; its anonymous pages are read from /proc/PID/mem.
Zero pages are counted, up to 4,096 of the others are kept, picked evenly."""
import os, random, re, subprocess, sys, time
name, cmd = sys.argv[1], sys.argv[2:]
p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stdin=subprocess.PIPE,
                     env={'PATH': '/usr/bin:/bin:/opt/node22/bin', 'HOME': '/tmp'})
if os.environ.get('AFTER'):                       # a compiler: stop it part way
    time.sleep(float(os.environ['AFTER']))
    pid = int(subprocess.run(['pgrep', '-n', '-P', str(p.pid)], capture_output=True, text=True).stdout or p.pid)
    os.kill(pid, 19)
else:
    while b'READY' not in p.stdout.readline(): pass
    pid = p.pid
pages, zero = [], 0
big = int(os.environ.get('MIN_MAPPING', 0))       # only mappings of at least so many bytes
mem = os.open(f'/proc/{pid}/mem', os.O_RDONLY); pm = os.open(f'/proc/{pid}/pagemap', os.O_RDONLY)
for line in open(f'/proc/{pid}/maps'):
    f = line.split()
    a, b = (int(x, 16) for x in f[0].split('-'))
    if f[4] != '0' or (len(f) > 5 and f[5] not in ('[heap]',) and not f[5].startswith('[anon')): continue
    if b - a < big: continue
    for at in range(a, b, 4096):
        e = os.pread(pm, 8, at // 4096 * 8)
        if len(e) < 8 or not e[7] >> 7: continue
        try: d = os.pread(mem, 4096, at)
        except OSError: continue
        if d.count(0) == 4096: zero += 1
        else: pages.append(d)
os.kill(pid, 18) if os.environ.get('AFTER') else None
p.kill()
if os.environ.get('AFTER'): subprocess.run(['kill', '-9', str(pid)])
random.seed(1)
keep = sorted(random.sample(range(len(pages)), min(4096, len(pages))))
open(name + '.pages', 'wb').write(b''.join(pages[i] for i in keep))
print(f'{name}\tpages {len(pages) + zero}\tzero {zero}\tkept {len(keep)}')
