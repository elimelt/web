import json, sys, collections, statistics
rows=[json.loads(l) for l in open(sys.argv[1])]
g=collections.defaultdict(list)
for r in rows:
    key=(r['ns'], r['label'].rsplit('-r',1)[0], r['accept'] if r['mode'] in('rv0','consistent') else '-')
    g[key].append(r)
order={'bench-1k':0,'bench-10k':1,'bench-50k':2}
for k in sorted(g, key=lambda k:(order[k[0]],k[1],k[2])):
    rs=g[k]; ms=sorted(r['ms'] for r in rs)
    print('%-10s %-22s %-5s n=%2d ms med %8.1f min %8.1f max %8.1f  MB %6.2f  apiCPU %.3f etcdCPU %.3f pages %d' % (k[0],k[1],k[2],len(rs),statistics.median(ms),ms[0],ms[-1],statistics.median(r['bytes'] for r in rs)/1e6, statistics.median(r['api_cpu_s'] for r in rs), statistics.median(r['etcd_cpu_s'] for r in rs), rs[0]['pages']))
