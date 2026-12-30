// Browser side: tap a part or a wire to read it, drag a probe, work the switch.

import { define, eachFrame, part } from "#lib/figure.ts";
import { ACROSS, ALL_CLOSED, ALL_OPEN, EVERY, HOMES, note, snap, type Amp, type State, type Volt } from "./model.ts";
import { schematic, spoken, table } from "./render.ts";

define("circuit-probes", (root) => {
  const drawing = part(root, "drawing");
  const first = root.hasAttribute("data-closed") ? ALL_CLOSED : ALL_OPEN;
  let state: State = first;
  let held: "plus" | "minus" | null = null;

  const draw = eachFrame(() => {
    const f = document.activeElement;
    const key = f && drawing.contains(f) ? (f.hasAttribute("data-do") ? `[data-do="${f.getAttribute("data-do")}"]` : `[data-probe="${f.getAttribute("data-probe")}"]`) : null;
    drawing.innerHTML = schematic(state);
    part(root, "checks").innerHTML = table(state);
    if (key) drawing.querySelector<SVGElement>(key)?.focus({ preventScroll: true });
  });
  const set = (next: Partial<State>, quiet = false): void => {
    state = { ...state, ...next };
    if (!quiet) {
      state = note(state);
      part(root, "spoken").textContent = spoken(state);
    }
    draw();
  };
  const act = (what: string): void => {
    if (what === "switch") set({ closed: !state.closed, seenClosed: true });
    else if (what === "open") set({ closed: false });
    else if (what === "closed") set({ closed: true, seenClosed: true });
    else if (what === "every") set({ taken: new Set(EVERY) });
    else if (what === "start") state = first, draw();
    else if (what[0] === "i") set({ cut: what as Amp });
    else {
      const [plus, minus] = ACROSS[what as Volt | "switch"] ?? ACROSS[what.replace("across-", "") as "switch"];
      set({ plus, minus, cut: null });
    }
  };

  drawing.addEventListener("click", (event) => {
    const b = (event.target as Element).closest("[data-do]");
    if (b) act(b.getAttribute("data-do")!);
  });
  drawing.addEventListener("keydown", (event) => {
    const el = event.target as Element;
    if ((event.key === "Enter" || event.key === " ") && el.hasAttribute("data-do")) {
      event.preventDefault();
      act(el.getAttribute("data-do")!);
    }
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (step && el.hasAttribute("data-probe")) {
      event.preventDefault();
      const which = el.getAttribute("data-probe") === "+" ? "plus" : "minus";
      const i = HOMES.findIndex((h) => h.node === state[which].node);
      set({ [which]: HOMES[(i + step + HOMES.length) % HOMES.length], cut: null });
    }
  });

  // The probe follows the finger along the wires. The finger holds the handle, so the tip keeps its distance from it.
  let offset: [number, number] = [0, 0];
  const point = (event: PointerEvent): [number, number] => {
    const svg = drawing.querySelector("svg")!;
    const box = svg.getBoundingClientRect();
    const [, , w, h] = svg.getAttribute("viewBox")!.split(" ").map(Number);
    return [((event.clientX - box.left) / box.width) * w, ((event.clientY - box.top) / box.height) * h];
  };
  drawing.addEventListener("pointerdown", (event) => {
    const p = (event.target as Element).closest<SVGElement>("[data-probe]");
    if (!p) return;
    held = p.getAttribute("data-probe") === "+" ? "plus" : "minus";
    const [x, y] = point(event);
    const at = state.cut ? snap([x, y]).at : state[held].at;
    offset = [at[0] - x, at[1] - y];
    drawing.setPointerCapture(event.pointerId);
    event.preventDefault();
    p.focus({ preventScroll: true });
  });
  drawing.addEventListener("pointermove", (event) => {
    if (!held) return;
    const [x, y] = point(event);
    set({ [held]: snap([x + offset[0], y + offset[1]]), cut: null }, true);
  });
  const drop = (): void => {
    if (held) set({});
    held = null;
  };
  drawing.addEventListener("pointerup", drop);
  drawing.addEventListener("pointercancel", drop);
  root.classList.add("pr-live");

  return { apply: (what) => what.split(" ").forEach(act), target: () => drawing };
});
