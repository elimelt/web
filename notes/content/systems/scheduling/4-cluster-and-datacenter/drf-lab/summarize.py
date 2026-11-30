"""Summarize pooled.json and placement.json into summary.json (median and
range over windows, or over windows x seeds).

    python3 -I summarize.py pooled.json placement.json summary.json
"""
import json, sys
import numpy as np

pooled, place = (json.load(open(p)) for p in sys.argv[1:3])


def stat(xs):
    xs = [x for x in xs if x is not None]
    return {'median': round(float(np.median(xs)), 4), 'min': round(float(min(xs)), 4),
            'max': round(float(max(xs)), 4), 'n': len(xs)}


out = {'pooled': {}, 'placement': {}}
for pol in ['drf', 'asset', 'ceei']:
    rows = [w[pol] for w in pooled.values()]
    out['pooled'][pol] = {k: stat([r[k] for r in rows]) for k in rows[0]}
out['pooled']['users'] = stat([w['users'] for w in pooled.values()])
out['pooled']['si_violation_frac_asset'] = stat([w['asset']['si_violations'] / w['users'] for w in pooled.values()])

runs = [r for w in place.values() for r in w]
for pol in ['drf', 'asset', 'cpu', 'slots-4', 'slots-8', 'slots-16', 'slots-32', 'slots-64']:
    rows = [r[pol] for r in runs]
    o = {k: stat([x[k] for x in rows]) for k in ['util_cpu', 'util_mem', 'backlogged', 'si_violations']}
    o['dom_spread'] = stat([x['dom_max'] / x['dom_min'] for x in rows if x['dom_min']])
    if 'lie_trials' in rows[0]:
        o['lie_trials'] = sum(x['lie_trials'] for x in rows)
        o['lie_trials_gaining'] = sum(x['lie_n_gain'] for x in rows)
        o['lie_max_gain'] = round(max(x['lie_max_gain'] for x in rows), 4)
    out['placement'][pol] = o
out['placement']['runs'] = len(runs)
out['placement']['users'] = stat([r['drf']['users'] for r in runs])
out['placement']['machines'] = stat([r['machines'] for r in runs])
out['placement']['tasks'] = stat([r['tasks'] for r in runs])
json.dump(out, open(sys.argv[3], 'w'), indent=1)
print(json.dumps(out, indent=1))
