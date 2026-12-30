// Prints 400 random states of the page's figure, as rows for gro.c.
// Run in notes/: node content/.../figure-rows.mjs rows|states
import { arrivals, read } from "../../../../../src/figures/systems/networks/linux-stack/merging-packets/gro-lab/row.ts";
let s = 8;
const below = (n) => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) >>> 8) % n;
for (let k = 0; k < 400; k++) {
  const row = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => n + (below(4) ? "" : "b") + (below(6) ? "" : "h") + (below(6) ? "" : "p"));
  for (let m = below(4); m > 0; m--) row.splice(below(8), 0, row.splice(below(8), 1)[0]);
  row.splice(below(2) ? 8 : below(9), 0, "|");
  const text = row.join(" ");
  if (process.argv[2] === "states") console.log(text);
  else console.log(arrivals(read(text)).map((p) => (p ? [p.flow, p.seq, p.len, p.flags, p.ack, p.id, p.ttl, p.ts].join(":") : "|")).join(" "));
}
