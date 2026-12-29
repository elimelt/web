// Browser side: step through the rounds, cut and repair links, change RIP's rule.
import { define, enable, part } from "#lib/figure.ts";
import type { Rule } from "./model.ts";
import { LAST, OPENING, clamp, parse, type State } from "./state.ts";
import { views } from "./render.ts";

/** Toggles kept; an older one is folded away once it no longer changes what is down. */
function toggle(toggles: number[], link: number): number[] {
  const down = new Set<number>();
  for (const i of toggles) if (!down.delete(i)) down.add(i);
  return [...[...down].filter((i) => i !== link), ...(down.has(link) ? [link] : []), link];
}

define("routing-two-maps", (root) => {
  let state: State = { ...OPENING };
  /** The map a sentence is about: RIP's, unless it says "see=ospf". */
  let about = "vector-map";
  const back = part<HTMLButtonElement>(root, "back");
  const on = part<HTMLButtonElement>(root, "on");
  const draw = () => {
    const focus = document.activeElement?.closest<SVGGElement>("[data-link]");
    const holder = focus && root.contains(focus) ? focus.closest<HTMLElement>("[data-part]")!.dataset.part : null;
    for (const [name, html] of Object.entries(views(state, true))) {
      const el = part(root, name);
      if (el.innerHTML !== html) el.innerHTML = html;
    }
    if (holder) part(root, holder).querySelector<SVGGElement>(`[data-link="${focus!.dataset.link}"]`)?.focus();
    for (const input of root.querySelectorAll<HTMLInputElement>("input")) input.checked = input.value === state.rule;
    // Not disabled at the ends, so the keyboard keeps its place.
    back.setAttribute("aria-disabled", String(state.t === 0));
    on.setAttribute("aria-disabled", String(state.t === LAST));
  };
  const go = (change: Partial<State>) => {
    state = { ...state, ...change };
    draw();
  };
  const cut = (el: Element | null) => {
    const link = el?.closest<SVGGElement>("[data-link]");
    if (link) go({ toggles: toggle(state.toggles, Number(link.dataset.link)), t: 0 });
    return Boolean(link);
  };
  back.addEventListener("click", () => go({ t: clamp(state.t - 1) }));
  on.addEventListener("click", () => go({ t: clamp(state.t + 1) }));
  root.addEventListener("click", (event) => {
    const el = event.target as Element;
    if (cut(el)) return;
    const cell = el.closest<HTMLElement>("[data-t]");
    if (cell) go({ t: Number(cell.dataset.t) });
  });
  root.addEventListener("keydown", (event) => {
    if ((event.key === "Enter" || event.key === " ") && (event.target as Element).matches("[data-link]")) {
      event.preventDefault();
      cut(event.target as Element);
    }
  });
  root.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    if (input.name === "rm-rule") go({ rule: input.value as Rule });
  });
  enable(root);
  draw();
  return {
    apply: (text) => {
      about = text.includes("see=ospf") ? "flood-map" : "vector-map";
      go(parse(text, state));
    },
    // On a phone the figure is taller than the screen, so the page goes to a
    // heading, and stops short of it by the bar that stands over the maps.
    target: () => {
      const heading = part(root, about).closest("section")!.querySelector("h3")!;
      heading.style.scrollMarginTop = `${root.querySelector<HTMLElement>(".rm-bar")!.offsetHeight}px`;
      return heading;
    },
  };
});
