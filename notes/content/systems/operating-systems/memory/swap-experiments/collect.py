"""Turns the guests' logs into the figure's data: collect.py LOGS... > recorded.json
A run is the mean of its last two rounds, in MB, and where its pages lay at the end."""
import json, os, re, sys

def run(text):
    rounds = [{k: int(v) for k, v in re.findall(r'(\w+)=(-?\d+)', l)} for l in text.splitlines() if l.startswith('pass=')]
    if 'status=0' not in text:
        return {'killed': 1} if re.search('oom-kill|Out of memory', text) else None
    last = rounds[-2:]
    mb = lambda k: round(sum(r[k] for r in last) / len(last) / 256, 1)
    disk = lambda k, s: round(sum(r[k] / 1024 - r[s] / 256 for r in last) / len(last), 1)
    end = rounds[-1]
    out = {'file': max(0, disk('pgpgin', 'pswpin')), 'in': mb('pswpin') + mb('zswpin'), 'out': mb('pswpout') + mb('zswpout'),
           'code': round(end['code_in'] / 256), 'busy': round(end['busy_in'] / 256), 'idle': round(end['idle_in'] / 256),
           'first': round(sum(r['pswpout'] for r in rounds[:3]) / 256)}
    if end['zswpout'] or 'zswap/stored_pages' in text and 'swap=zswap' in text:
        out['in'], out['out'], out['unpack'], out['pack'] = mb('pswpin'), mb('pswpout'), mb('zswpin'), mb('zswpout')
        out['kept'] = round(int(re.search(r'zswap/stored_pages (\d+)', text)[1]) / 256)
    z = re.search(r'zram0/mm_stat +\d+ +\d+ +(\d+)', text) if 'swap=zram' in text else re.search(r'zswap/pool_total_size (\d+)', text) if 'swap=zswap' in text else None
    out['pool'] = round(int(z[1]) / 2**20) if z else 0
    return out

runs = {}
for path in sys.argv[1:]:
    name = os.path.basename(path)[:-4].split('-')
    _, swap, idle, busy, kind, swappiness, gen, seed = name
    r = run(open(path, errors='replace').read())
    if r: runs[f'{swap} {kind} {idle} {busy}'] = r
json.dump(runs, sys.stdout, separators=(',', ':'), sort_keys=True)
