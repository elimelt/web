"""Turn the downloaded Google 2011 trace slice into compact arrays.

For each task_events part (one window of about 1.4 hours), keep the first
SUBMIT event of every task (job ID, task index) whose CPU and memory requests
are both positive, in submission order. Requests are normalized by the trace
to the largest machine (1.0). Machines are the trace's ADD events, first
capacity seen per machine.

    python3 -I prep.py DATA_DIR OUT_DIR
"""
import sys, os
import numpy as np
import pandas as pd

data, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
cols = ['time', 'missing', 'job', 'idx', 'machine', 'etype', 'user', 'sclass',
        'prio', 'cpu', 'mem', 'disk', 'diffm']
for name in sorted(os.listdir(data)):
    if not name.startswith('te-'):
        continue
    df = pd.read_csv(os.path.join(data, name), header=None, names=cols,
                     usecols=['time', 'job', 'idx', 'etype', 'user', 'prio', 'cpu', 'mem'])
    s = df[(df.etype == 0) & (df.cpu > 0) & (df.mem > 0)].sort_values('time', kind='stable')
    s = s.drop_duplicates(['job', 'idx'], keep='first')
    users, uid = np.unique(s.user.values, return_inverse=True)
    w = name[3:6]
    np.savez_compressed(os.path.join(out, f'w{w}.npz'), user=uid.astype(np.int32),
                        cpu=s.cpu.values.astype(np.float64), mem=s.mem.values.astype(np.float64),
                        prio=s.prio.values.astype(np.int16))
    print(w, 'tasks', len(s), 'users', len(users),
          'cpu', round(s.cpu.sum(), 1), 'mem', round(s.mem.sum(), 1))

m = pd.read_csv(os.path.join(data, 'machine_events.csv.gz'), header=None,
                names=['time', 'machine', 'etype', 'platform', 'cpu', 'mem'])
m = m[(m.etype == 0) & (m.cpu > 0) & (m.mem > 0)].drop_duplicates('machine', keep='first')
np.savez_compressed(os.path.join(out, 'machines.npz'), cpu=m.cpu.values, mem=m.mem.values)
print('machines', len(m), 'cpu', round(m.cpu.sum(), 1), 'mem', round(m.mem.sum(), 1))
print(m.groupby(['cpu', 'mem']).size().sort_values(ascending=False).head(6))
