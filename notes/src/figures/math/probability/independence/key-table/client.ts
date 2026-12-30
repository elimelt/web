// Browser side: choose the cipher that was seen, and strike keys out.

import { define, enable, part } from "#lib/figure.ts";
import { WORDS, cipher } from "./model.ts";
import { START, summary, verdict } from "./render.ts";

define("pb-key-table", (root) => {
  const radios = [...root.querySelectorAll<HTMLInputElement>("input")];
  const buttons = [...root.querySelectorAll<HTMLButtonElement>("[data-key]")];
  let keys = [...START.keys];
  let seen = START.seen;

  const show = () => {
    for (const r of radios) r.checked = Number(r.value) === seen;
    for (const b of buttons) {
      const k = Number(b.dataset.key);
      const used = keys.includes(k);
      b.setAttribute("aria-pressed", `${used}`);
      b.setAttribute("aria-label", `Key ${WORDS[k]} ${used ? "in use" : "struck out"}`);
      // Someone has to hold a key: the last one stays.
      b.disabled = used && keys.length === 1;
    }
    for (const cell of root.querySelectorAll<HTMLElement>("[data-cell]")) {
      const [m, k] = [...cell.dataset.cell!].map(Number);
      const used = keys.includes(k);
      cell.classList.toggle("kt-out", !used);
      cell.classList.toggle("kt-hit", used && cipher(m, k) === seen);
    }
    for (const m of [0, 1, 2, 3]) {
      const v = verdict(seen, m, keys);
      const el = part(root, `after${m}`);
      el.textContent = v;
      el.classList.toggle("kt-none", v === "ruled out");
    }
    part(root, "summary").textContent = summary(seen, keys);
  };

  enable(root);
  for (const r of radios) r.addEventListener("change", () => ((seen = Number(r.value)), show()));
  for (const b of buttons)
    b.addEventListener("click", () => {
      const k = Number(b.dataset.key);
      keys = keys.includes(k) ? keys.filter((x) => x !== k) : [...keys, k].sort();
      show();
    });
  show();

  return {
    /** The keys in use, by name: "00 01 10". The cipher seen is the drawn one again. */
    apply(to) {
      seen = START.seen;
      keys = to.split(" ").map((w) => WORDS.indexOf(w));
      show();
    },
  };
});
