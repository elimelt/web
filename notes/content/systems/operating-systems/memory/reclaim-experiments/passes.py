"""passes.py FILE: MB of the new file that had to come from the disk again, per pass, and what was left of the old one"""
import re,sys,collections
name=None; R=collections.OrderedDict()
for l in open(sys.argv[1],errors='ignore'):
    if m:=re.match(r'## (\w) moved (\d+)',l): name=(m[1],int(m[2])); run=dict(ref=[],act=[],look=[]); R.setdefault(name,[]).append(run); base=None
    elif l.startswith('##'): name=None
    elif name and (m:=re.search(r'at=(\w+) .*refault_file=(\d+) workingset_activate_file=(\d+)',l)): 
        run['ref'].append(int(m[2])/256); run['act'].append(int(m[3])/256)
    elif name and (m:=re.search(r'hot=(\S+) .*next=(\S+)',l)): run['look'].append((round(100*float(m[1])),round(100*float(m[2]))))
for k,v in R.items():
    for r in v: print(k,'refault MB/pass',[round(b-a) for a,b in zip(r['ref'],r['ref'][1:])],'old/new',r['look'][:8])
