// a buffer and a list of small nodes, dead on return
byte[] buf = new byte[garbageBytes / 2];
buf[r.nextInt(buf.length)] = (byte) acc;
int smalls = (garbageBytes / 2) / 40;
ArrayList<Node> tmp = new ArrayList<>(smalls);
Node prev = null;
for (int i = 0; i < smalls; i++) {
    prev = new Node(prev, acc + i);
    tmp.add(prev);
}
acc += tmp.get(r.nextInt(smalls)).v + buf[0];
// one request in twenty replaces a cached entry
if (r.nextDouble() < churn) {
    int k = r.nextInt(n);
    c[k] = newEntry(k, r);
}
return acc;
