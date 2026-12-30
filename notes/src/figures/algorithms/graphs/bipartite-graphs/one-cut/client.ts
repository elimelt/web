// Browser side: press a line to cut it, or a vertex to paint from it.
import { define, part } from "#lib/figure.ts";
import { EDGES, VERTICES, paint } from "./model.ts";
import { drawing, statusHtml, triedHtml } from "./render.ts";

define("bipartite-one-cut", (root) => {
  const draw = part(root, "draw");
  const status = part(root, "status");
  const tried = new Map<string, string>();
  let start = "a";
  let cut: string | null = null;

  const show = (focus?: string) => {
    const p = paint(start, cut);
    draw.innerHTML = drawing(p);
    for (const el of draw.querySelectorAll("[role=button]")) el.setAttribute("tabindex", "0");
    draw.classList.add("oc-live");
    status.innerHTML = statusHtml(p);
    if (cut && p.clash.length) tried.set(cut, triedHtml(p));
    part(root, "tried").hidden = !tried.size;
    part(root, "list").innerHTML = [...tried.values()].join("");
    if (focus) draw.querySelector<SVGElement>(focus)?.focus({ preventScroll: true });
  };

  const press = (event: Event): boolean => {
    const el = (event.target as Element).closest<SVGElement>("[data-l], [data-v]");
    if (!el) return false;
    const { l, v } = el.dataset;
    if (l) cut = cut === l ? null : l;
    else start = v!;
    show(l ? `[data-l="${l}"]` : `[data-v="${v}"]`);
    return true;
  };

  show();
  draw.classList.remove("oc-live"); // nothing moves before the first press
  draw.addEventListener("click", press);
  draw.addEventListener("keydown", (event) => {
    if ((event.key === "Enter" || event.key === " ") && press(event)) event.preventDefault();
  });
  return {
    /** "a" paints from a with nothing cut; "a bg" also cuts b–g. */
    apply(state) {
      const [s, c] = state.split(" ");
      if (!VERTICES.includes(s)) return;
      start = s;
      cut = EDGES.includes(c) ? c : null;
      show();
    },
    target: () => draw,
  };
});
