import { define, enable, part } from "#lib/figure.ts";
import { NAMES, run, type Case, type Kind } from "./model.ts";
import { FIRST, MB_MAX, adjText, charge, log, momentOf, rows } from "./render.ts";

define("oom-counts", (root) => {
  let c: Case = FIRST;
  let at = 0;
  const input = (name: string) => part<HTMLInputElement>(root, name);

  const draw = () => {
    const o = run(c);
    at = Math.min(at, o.moments.length);
    const m = momentOf(o, at);
    part(root, "charge").innerHTML = charge(c, m, at >= o.moments.length, o.end);
    rows(c, m).forEach((html, i) => {
      part(root, `bar-${i}`).innerHTML = html;
      part(root, `row-${i}`).toggleAttribute("data-dead", !m.alive[i]);
    });
    const held = document.activeElement instanceof HTMLElement && root.contains(document.activeElement) ? document.activeElement.dataset.at : undefined;
    part(root, "log").innerHTML = log(c, o, at);
    if (held !== undefined) root.querySelector<HTMLElement>(`[data-at="${at}"]`)?.focus();
    for (const b of root.querySelectorAll<HTMLElement>("[data-kind]")) b.setAttribute("aria-pressed", String(b.dataset.kind === c.kind));
    NAMES.forEach((_, i) => {
      if (i < 2) {
        input(`mb-${i}`).value = String(c.mb[i]);
        part(root, `mb-out-${i}`).textContent = String(c.mb[i]);
      }
      input(`adj-${i}`).value = String(c.adj[i]);
      part(root, `adj-out-${i}`).textContent = adjText(c.adj[i]);
    });
    input("group").checked = c.group;
  };

  root.addEventListener("input", () => {
    at = 0;
    c = {
      ...c,
      mb: [Number(input("mb-0").value), Number(input("mb-1").value)],
      adj: [0, 1, 2].map((i) => Number(input(`adj-${i}`).value)) as Case["adj"],
      group: input("group").checked,
    };
    draw();
  });
  root.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("button");
    if (!b) return;
    if (b.dataset.kind) {
      c = { ...c, kind: b.dataset.kind as Kind };
      at = 0;
    } else if (b.dataset.at) at = Number(b.dataset.at);
    draw();
  });
  enable(root);
  draw();

  return {
    /** "kind serverMB adj helperMB adj jobAdj group moment" */
    apply(state) {
      const [kind, ...v] = state.split(" ");
      const n = v.map(Number);
      c = { kind: kind as Kind, mb: [Math.min(n[0], MB_MAX[0]), Math.min(n[2], MB_MAX[1])], adj: [n[1], n[3], n[4]], group: n[5] === 1 };
      at = n[6] ?? 0;
      draw();
    },
    target: () => part(root, "charge"),
  };
});
