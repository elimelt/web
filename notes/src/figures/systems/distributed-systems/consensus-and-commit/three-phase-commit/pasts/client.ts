// Browser side: change the protocol or what a database remembers, and the
// pasts that fit are worked out again.

import { define, part } from "#lib/figure.ts";
import { answer, type Known, type Proto, type Record } from "./model.ts";
import { RECORDS, FIRST, mapHtml, optionsHtml, verdictHtml } from "./render.ts";

define("commit-pasts", (root) => {
  const radios = [...root.querySelectorAll<HTMLInputElement>("input[type=radio]")];
  const selects = ["A", "B", "C"].map((d) => part<HTMLSelectElement>(root, d));
  let { proto, known } = FIRST;

  const draw = () => {
    for (const r of radios) r.checked = r.value === proto;
    selects.forEach((s, i) => {
      s.innerHTML = optionsHtml(proto, i, known[i]);
      s.value = known[i] ?? "";
    });
    const a = answer(proto, known);
    part(root, "map").innerHTML = mapHtml(proto, a);
    part(root, "verdict").innerHTML = verdictHtml(proto, known, a);
  };

  for (const el of [...radios, ...selects]) el.disabled = false;
  for (const r of radios) {
    // Two of these figures on a page would share a radio group without this.
    r.name = `cp-proto-${root.id}`;
    r.addEventListener("change", () => {
      proto = r.value as Proto;
      // Only three-phase commit has a "ready".
      known = known.map((k) => (k && !RECORDS[proto].includes(k) ? "yes" : k)) as Known;
      draw();
    });
  }
  selects.forEach((s, i) => s.addEventListener("change", () => {
    known = known.with(i, (s.value || null) as Record | null) as Known;
    draw();
  }));
  draw();
  return {
    /** "3pc:silent,ready,yes" */
    apply(state) {
      const [p, records] = state.split(":");
      proto = p as Proto;
      known = records.split(",").map((r) => (r === "silent" ? null : r)) as Known;
      draw();
    },
  };
});
