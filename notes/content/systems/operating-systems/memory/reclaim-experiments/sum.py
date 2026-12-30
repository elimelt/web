"""sum.py: one line per run from sched's output on stdin: end time, share of the hot file cached at each look, final lists"""
import sys,re
cur=None
def flush():
    if cur: print(cur['name'],'|',' '.join(cur['hot']),'|',cur.get('lists',''),'|t',cur.get('t'))
for l in sys.stdin:
    if l.startswith('##'): flush(); cur=dict(name=l[3:].strip(),hot=[])
    elif cur is None: continue
    elif l.startswith('look'): cur['hot'].append(str(round(100*float(re.search(r'hot=([\d.]+)',l)[1])))+('/'+str(round(100*float(m[1]))) if (m:=re.search(r'next=([\d.]+)',l)) else '')); cur['t']=l.split()[1][2:]
    elif l.startswith('stat'): cur['lists']=' '.join(l.split()[2:])
flush()
