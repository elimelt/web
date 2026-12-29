import { BASE, PHONES, SCENES, alone, merge, type Cell, type Phone, type Rule, type Step } from "./model.ts";

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** One copy, each run of characters marked with who typed it. */
function copyHtml(cells: Cell[]): string {
  let out = "";
  for (let i = 0; i < cells.length; ) {
    let j = i;
    while (j < cells.length && cells[j].who === cells[i].who && cells[j].gone === cells[i].gone) j++;
    const cls = [cells[i].who === "Ana" ? "ana" : cells[i].who === "Ben" ? "ben" : "", cells[i].gone ? "gone" : ""].join(" ").trim();
    const text = esc(cells.slice(i, j).map((c) => c.ch).join(""));
    out += cells[i].gone ? `<del class="${cls}">${text}</del>` : `<span class="${cls}">${text}</span>`;
    i = j;
  }
  return out || "&nbsp;";
}

export function outcome(rule: Rule, steps: Record<Phone, Step[]>) {
  const m = merge(rule, BASE, steps);
  const same = m.Ana.text() === m.Ben.text();
  return {
    copies: { Ana: copyHtml(m.Ana.cells()), Ben: copyHtml(m.Ben.cells()) } as Record<Phone, string>,
    same,
    verdict: same ? "Both phones show the same text." : "The phones show different texts, and neither knows.",
  };
}

export function render(rule: Rule, scene: string): string {
  const steps = SCENES[scene];
  const o = outcome(rule, steps);
  const phone = (p: Phone) => `<div class="tp-phone">
    <label><b class="${p.toLowerCase()}-name">${p}</b> types, offline
      <input name="${p}" value="${esc(alone(BASE, steps[p]))}" maxlength="48" autocomplete="off" autocapitalize="off" spellcheck="false" disabled></label>
    <p class="tp-after">${p}’s phone, after hearing ${p === "Ana" ? "Ben" : "Ana"}’s edits</p>
    <p class="tp-copy" data-part="copy${p}">${o.copies[p]}</p>
  </div>`;
  return `<div class="tp-phones">${PHONES.map(phone).join("")}</div>
  <p class="tp-verdict${o.same ? "" : " tp-differ"}" data-part="verdict" aria-live="polite">${o.verdict}</p>`;
}
