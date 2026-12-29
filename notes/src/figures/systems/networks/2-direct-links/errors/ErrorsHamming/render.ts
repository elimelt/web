import { CHECKS, VALUE, holds, ones, read, receive, state, type Received } from "./model.ts";

export interface Place { cls: string; bit: string; label: string }

export function places(r: Received, flips: Set<number>, parity: boolean): Place[] {
  return r.word.map((bit, i) => {
    const spare = i === 0 && !parity;
    const flipped = flips.has(i) && !spare;
    const check = CHECKS.includes(i) || (i === 0 && parity);
    const cls = ["em-bit", check && "em-check", flipped && "em-flipped", r.repair === i && "em-repair", spare && "em-spare"].filter(Boolean).join(" ");
    const label = spare ? "place 0, spare" : `place ${i}, ${check ? "check bit" : "data"}: ${bit}${flipped ? ", flipped" : ""}${r.repair === i ? ", the receiver flips it" : ""}`;
    return { cls, bit: spare ? "" : String(bit), label };
  });
}

/** One small copy of the grid per check, its places shaded, a dot for every 1. */
export function groups(r: Received): string {
  return CHECKS.map((p) => {
    const ok = holds(r.word, p);
    const count = r.word.reduce((c, b, i) => c + (i & p ? b : 0), 0);
    const dots = r.word.map((b, i) => `<i class="${i & p ? "em-in" : ""}">${b && i & p ? "•" : ""}</i>`).join("");
    return `<li class="${ok ? "" : "em-odd"}"><span class="em-mini" aria-hidden="true">${dots}</span><span class="em-count">group <b>${p}</b>: ${count} ones, <span class="em-parity-of">${ok ? "even" : "<b>odd</b>"}</span></span></li>`;
  }).join("");
}

const same = (r: Received): boolean => r.after.every((b, i) => b === r.sent[i]);

export function verdict(r: Received, flips: Set<number>, parity: boolean): string {
  const odd = CHECKS.filter((p) => r.syndrome & p);
  const sum = odd.length > 1 ? `${odd.join(" + ")} = ${r.syndrome}` : `${r.syndrome}`;
  const arrived = read(r.word), got = read(r.after);
  const k = [...flips].filter((i) => parity || i).length;
  const total = ones(r.word);
  const all = parity ? ` All 16 places hold ${total} ones, ${total % 2 ? "odd" : "even"}.` : "";
  if (r.refused) return `The odd groups say ${sum}.${all} One flip would have made that odd, so at least two bits have flipped. <b>The receiver changes nothing and reports an error.</b>`;
  if (r.repair === null) {
    if (!k) return `Every group is even.${all} <b>The receiver reads ${got}</b>, the number that was sent.`;
    return `Every group is even.${all} The receiver sees nothing wrong and <b class="em-bad">reads ${got}</b>. ${VALUE} was sent.`;
  }
  const lead = r.repair === 0 ? `Every group is even.${all} The receiver concludes that place 0 is wrong.` : `The odd groups say ${sum}.${all} The receiver flips place ${r.repair}.`;
  if (same(r)) return `${lead} That turns ${arrived === got ? "a damaged check bit back, and the number still reads" : `${arrived} back into`} <b>${got}</b>, the number that was sent.`;
  const hit = flips.has(r.repair) ? "That bit was damaged, but it wasn’t the only one." : "That bit was fine.";
  return `${lead} ${hit} The receiver now <b class="em-bad">reads ${got}</b>, with ${r.after.filter((b, i) => b !== r.sent[i]).length} bits wrong, and ${VALUE} was sent.`;
}

export function render(start: string): string {
  const { flips, parity } = state(start);
  const r = receive(flips, parity);
  const bits = places(r, flips, parity)
    .map((p, i) => `<button type="button" class="${p.cls}" data-i="${i}" tabindex="${i === 1 ? 0 : -1}" aria-label="${p.label}" aria-pressed="${flips.has(i)}" disabled><small>${i}</small><span>${p.bit}</span></button>`)
    .join("");
  return `<div class="em-board"><div class="em-grid" data-part="grid" role="group" aria-label="Sixteen numbered places. Arrow keys move, Enter flips.">${bits}</div>
<div class="em-side"><p>The four groups, with a dot for every 1</p><ul class="em-groups" data-part="groups">${groups(r)}</ul></div></div>
<label class="em-parity"><input type="checkbox" name="parity"${parity ? " checked" : ""} disabled> Use place 0 to make the count of all ones even</label>
<p class="em-verdict" data-part="verdict" aria-live="polite">${verdict(r, flips, parity)}</p>`;
}
