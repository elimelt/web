// Prints packet sequences for gro.c, one a line. A packet is
// flow:seq:len:flags:ack:id:ttl:ts and "|" ends a poll. Same seed, same file.
let s = 20261229;
const rnd = () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
const below = (n) => Math.floor(rnd() * n);
const maybe = (p) => rnd() < p;
const PSH = 8;

function flow(f, n, o) {
  const out = [];
  let seq = 1000 + below(1e6), id = below(65536), ack = 5000, ttl = 64, ts = 7;
  const step = maybe(0.8) ? 1 : 0;
  for (let i = 0; i < n; i++) {
    let len = o.mss, flags = 0;
    if (maybe(o.short)) len = 100 + below(o.mss - 100);
    if (maybe(o.empty)) len = 0;
    if (maybe(o.push)) flags |= PSH;
    if (maybe(o.odd)) flags |= [1, 2, 4, 32, 64, 128][below(6)];
    if (maybe(o.odd)) ack += 100;
    if (maybe(o.odd)) ttl = 60 + below(5);
    if (maybe(o.odd)) ts++;
    if (maybe(o.odd)) id += below(4);
    out.push({ f, seq, len, flags, ack, id: id & 65535, ttl, ts });
    seq += len;
    id += step;
  }
  return out;
}
function interleave(lists) {
  const out = [], q = lists.map((l) => [...l]);
  while (q.some((l) => l.length)) {
    const l = q[below(q.length)];
    if (l.length) out.push(l.shift());
  }
  return out;
}
const show = (p) => (p ? [p.f, p.seq, p.len, p.flags, p.ack, p.id, p.ttl, p.ts].join(":") : "|");
const print = (a) => console.log(a.map(show).join(" "));
const none = { mss: 1448, short: 0, empty: 0, push: 0, odd: 0 };

// The named ones: in order, a neighbour swap, a push on the fourth, two flows, all apart.
const eight = flow(0, 8, none);
print(eight);
print([0, 1, 2, 4, 3, 5, 6, 7].map((i) => eight[i]));
print(eight.map((p, i) => (i === 3 ? { ...p, flags: PSH } : p)));
const [a, b] = [flow(0, 4, none), flow(1, 4, none)];
print([0, 1, 2, 3].flatMap((i) => [a[i], b[i]]));
print([1, 0, 3, 2, 5, 4, 7, 6].map((i) => eight[i]));
// Eight flows in turn, then nine; and more than fits one buffer.
for (const n of [8, 9]) {
  const fs = Array.from({ length: n }, (_, f) => flow(f, 4, none));
  print([0, 1, 2, 3].flatMap((i) => fs.map((l) => l[i])));
}
print(flow(0, 60, none));

for (let k = 0; k < 592; k++) {
  const harsh = k % 3;
  const flows = maybe(0.6) ? 1 + below(3) : 1 + below(12);
  const o = {
    mss: maybe(0.8) ? 1448 : 536,
    short: maybe(0.5) ? 0.15 : 0,
    empty: maybe(0.3) ? 0.1 : 0,
    push: maybe(0.6) ? 0.15 : 0,
    odd: harsh === 2 ? 0.05 : 0,
  };
  const row = interleave(Array.from({ length: flows }, (_, f) => flow(f, 1 + below(flows > 3 ? 6 : 14), o)));
  if (harsh) for (let m = below(5); m > 0; m--) row.splice(below(row.length), 0, row.splice(below(row.length), 1)[0]);
  if (maybe(0.1)) row.splice(below(row.length), 0, { ...row[below(row.length)] });
  for (let m = maybe(0.4) ? 1 + below(3) : 0; m > 0; m--) {
    const at = 1 + below(row.length);
    if (row[at - 1] && row[at]) row.splice(at, 0, null);
  }
  print(row);
}
