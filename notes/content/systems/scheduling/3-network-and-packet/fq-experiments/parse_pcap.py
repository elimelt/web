import struct, sys, json, collections
path, out = sys.argv[1], sys.argv[2]
f = open(path,'rb'); gh = f.read(24)
magic = struct.unpack('<I', gh[:4])[0]; assert magic == 0xa1b2c3d4
rows = []
while True:
    h = f.read(16)
    if len(h) < 16: break
    ts, tus, incl, orig = struct.unpack('<IIII', h)
    d = f.read(incl)
    t = ts + tus*1e-6
    et = struct.unpack('!H', d[12:14])[0]; off = 14
    if et == 0x8100: et = struct.unpack('!H', d[16:18])[0]; off = 18
    key = None
    if et == 0x0800:
        ihl = (d[off] & 15)*4; proto = d[off+9]; src = d[off+12:off+16]; dst = d[off+16:off+20]
        sp = dp = 0
        if proto in (6,17) and len(d) >= off+ihl+4: sp, dp = struct.unpack('!HH', d[off+ihl:off+ihl+4])
        key = ('4', src.hex(), dst.hex(), proto, sp, dp)
    elif et == 0x86dd:
        proto = d[off+6]; src = d[off+8:off+24]; dst = d[off+24:off+40]; sp = dp = 0
        if proto in (6,17): sp, dp = struct.unpack('!HH', d[off+40:off+44])
        key = ('6', src.hex(), dst.hex(), proto, sp, dp)
    else:
        key = ('L2', d[6:12].hex(), et)
    rows.append((t, orig, key))
t0 = rows[0][0]
ids = {}; pk = []
for t, L, k in rows:
    i = ids.setdefault(k, len(ids)); pk.append((round(t - t0, 6), L, i))
sizes = collections.Counter(L for _, L, _ in pk)
print('packets', len(pk), 'flows(5-tuple, directional)', len(ids), 'duration', pk[-1][0], 'bytes', sum(L for _, L, _ in pk))
print('size min/max', min(sizes), max(sizes), 'top sizes', sizes.most_common(8))
json.dump(pk, open(out, 'w'))
