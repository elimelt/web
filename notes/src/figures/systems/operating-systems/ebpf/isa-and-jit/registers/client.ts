// Browser side: pick an operation, then a pair by pointer or arrow keys.

import { define, enable, part } from "#lib/figure.ts";
import { START, codeHtml, tableHtml, type State } from "./render.ts";

define("bpf-register-grid", (root) => {
  const table = part(root, "table"), code = part(root, "code");
  let at: State = { ...START };

  const draw = (focus = false) => {
    table.innerHTML = tableHtml(at);
    code.innerHTML = codeHtml(at);
    if (focus) table.querySelector<HTMLElement>('[tabindex="0"]')!.focus();
  };
  const go = (next: Partial<State>, focus = false) => {
    at = { ...at, ...next };
    draw(focus);
  };

  root.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    if (input.name === "op") go({ id: input.value });
  });
  table.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-d]");
    if (b) go({ d: Number(b.dataset.d), s: Number(b.dataset.s) }, true);
  });
  table.addEventListener("keydown", (event) => {
    const by = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[event.key];
    if (!by) return;
    event.preventDefault();
    const keep = (n: number) => Math.max(0, Math.min(9, n));
    go({ d: keep(at.d + by[0]), s: keep(at.s + by[1]) }, true);
  });
  enable(root);
  draw();
  return {
    /** "/=" picks an operation; "/= 1 3" a pair with it. */
    apply(state) {
      const m = state.match(/^(.*?)(?: (\d) (\d))?$/)!;
      for (const i of root.querySelectorAll<HTMLInputElement>('[name="op"]')) i.checked = i.value === m[1];
      go({ id: m[1], ...(m[2] ? { d: Number(m[2]), s: Number(m[3]) } : {}) });
    },
  };
});
