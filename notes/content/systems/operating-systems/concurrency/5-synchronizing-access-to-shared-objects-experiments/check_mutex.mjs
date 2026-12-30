// Runs mutex.c's lock and unlock in every order of single steps, for a few threads that each lock twice.
// node check_mutex.mjs
export function search({ threads = 3, each = 2, compare = true, afterSleep = 2 } = {}) {
  // pc: 0 compare-exchange, 1 exchange, 2 futex_wait, 3 inside, 4 unlock's exchange, 5 wake, "z" asleep
  const init = { w: 0, asleep: [], t: Array.from({ length: threads }, () => ({ pc: 0, old: 0, slept: false, left: each })) };
  const from = new Map([[JSON.stringify(init), null]]);
  let layer = [init];
  const steps = (s) => {
    const path = [];
    for (let k = JSON.stringify(s); from.get(k); k = from.get(k)[0]) path.unshift(from.get(k)[1]);
    return path;
  };
  while (layer.length) {
    const next = [];
    for (const s of layer) {
      if (s.t.filter((t) => t.pc === 3 || t.pc === 4).length > 1) return { ok: false, why: "two inside", path: steps(s) };
      let moved = false;
      for (let i = 0; i < threads; i++) {
        if (!s.t[i].left || s.t[i].pc === "z") continue;
        moved = true;
        const c = structuredClone(s);
        const t = c.t[i];
        let did = "";
        if (t.pc === 0) { did = `reads ${c.w}`; if (c.w === 0) { c.w = 1; t.pc = 3; } else t.pc = 1; }
        else if (t.pc === 1) { const mark = t.slept ? afterSleep : 2; did = `swaps in ${mark}, gets ${c.w}`; t.pc = c.w === 0 ? 3 : 2; c.w = mark; }
        else if (t.pc === 2) { if (!compare || c.w === 2) { did = "sleeps"; t.pc = "z"; t.slept = afterSleep !== 2; c.asleep.push(i); } else { did = "is not put to sleep"; t.pc = 1; } }
        else if (t.pc === 3) { did = "is inside"; t.pc = 4; }
        else if (t.pc === 4) { did = `unlocks, gets ${c.w}`; t.old = c.w; c.w = 0; t.pc = 5; }
        else { const w = t.old === 2 ? c.asleep.shift() : undefined; did = w === undefined ? "wakes nobody" : `wakes ${w}`; if (w !== undefined) c.t[w].pc = 1; t.pc = 0; t.old = 0; t.slept = false; t.left--; }
        const k = JSON.stringify(c);
        if (from.has(k)) continue;
        from.set(k, [JSON.stringify(s), `thread ${i} ${did}`]);
        next.push(c);
      }
      if (!moved && s.t.some((t) => t.left)) return { ok: false, why: "asleep for good", path: steps(s) };
    }
    layer = next;
  }
  return { ok: true, states: from.size };
}
if (process.argv[1]?.endsWith("check_mutex.mjs")) {
  for (const [name, o] of [["as printed", {}], ["sleeping without comparing", { compare: false }], ["a woken thread takes it with 1", { afterSleep: 1 }]]) {
    const r = search(o);
    console.log(`${name}: ${r.ok ? `holds in all ${r.states} states` : `${r.why} after ${r.path.length} steps\n  ${r.path.join("\n  ")}`}`);
  }
}
