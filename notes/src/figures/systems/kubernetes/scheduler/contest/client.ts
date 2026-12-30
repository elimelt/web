// Browser side. It opens on the recorded run: press a pod to see its scores.
// By hand, press a pod and then a node, or drag with a mouse. From the keyboard, Enter on a pod moves on to the nodes and Enter on a
// node back to the pods; arrow keys walk along either.

import { define, part } from "#lib/figure.ts";
import { again, ask, current, finished, isReader, look, placed, put, reordered, start, take, type Game, type View } from "./game.ts";
import { NODES, PODS, fits } from "./model.ts";
import { chipHtml, chips, chosen, nodeHtml, nodeLabel, pressable, statusHtml } from "./render.ts";

define("pod-contest", (root) => {
  const tray = part(root, "chips");
  const nodes = part(root, "nodes");
  const status = part(root, "status");
  const restart = part<HTMLButtonElement>(root, "again");
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  let g: Game = start("least");

  const chip = (i: number) => tray.querySelector<HTMLButtonElement>(`[data-pod="${i}"]`)!;
  const nodeAt = (name: string) => nodes.querySelector<HTMLButtonElement>(`[data-node="${name}"]`)!;

  function draw(): void {
    const now = current(g);
    // Keep the elements, so focus and a drag carry on.
    chips(g).forEach((c, k) => {
      const el = chip(c.pod);
      if (tray.children[k] !== el) tray.insertBefore(el, tray.children[k]);
      if (el.innerHTML !== c.html) el.innerHTML = c.html;
      el.className = `pc-chip pc-${c.state}`;
      el.setAttribute("aria-label", c.label);
      el.disabled = !c.press;
      if (g.view === "arrive") el.removeAttribute("aria-pressed");
      else el.setAttribute("aria-pressed", String(c.pod === now));
    });
    const win = chosen(g);
    for (const n of NODES) {
      const el = nodeAt(n.name);
      el.innerHTML = nodeHtml(g, n);
      el.setAttribute("aria-label", nodeLabel(g, n));
      el.disabled = !pressable(g, n);
      el.classList.toggle("pc-won", win === n.name);
      el.classList.toggle("pc-idle", isReader(g) && now === null);
    }
    status.innerHTML = statusHtml(g);
    status.classList.toggle("pc-end", finished(g));
    restart.hidden = !isReader(g) || !placed(g.mine[g.view]);
    // A recomputed order is none of the four, so that each of them can be pressed.
    for (const r of radios) r.checked = r.value === g.view && (isReader(g) || g.replay.recorded);
  }

  const set = (next: Game) => {
    g = next;
    draw();
  };

  function pressPod(i: number, keyboard: boolean): void {
    if (g.view === "all") {
      set(take(g, i));
      if (keyboard && g.held !== null) nodeAt(fits(PODS[i], g.mine.all)[0]?.name ?? NODES[0].name).focus();
    } else if (!isReader(g)) {
      const step = g.replay.order.indexOf(i);
      set({ ...g, step: g.step === step ? null : step, asked: null });
    } else if (keyboard) {
      nodeAt(fits(PODS[i], g.mine.arrive)[0].name).focus();
    }
  }

  function pressNode(name: string, keyboard: boolean): void {
    if (!isReader(g)) return set(ask(g, name));
    const had = current(g);
    if (had === null) return;
    set(put(g, name));
    if (!keyboard || g.refused) return;
    if (finished(g)) restart.focus();
    else if (g.view === "all") tray.querySelector<HTMLButtonElement>(".pc-tray")?.focus();
  }

  const at = (event: Event, what: string) => (event.target as Element).closest<HTMLElement>(`[data-${what}]`);

  let dragged = false;
  root.addEventListener("click", (event) => {
    if (dragged) {
      dragged = false;
      return;
    }
    const keyboard = event.detail === 0;
    const p = at(event, "pod");
    const n = at(event, "node");
    if (p) pressPod(Number(p.dataset.pod), keyboard);
    else if (n) pressNode(n.dataset.node!, keyboard);
  });
  restart.addEventListener("click", () => {
    set(again(g));
    (g.view === "all" ? chip(0) : nodeAt(NODES[0].name)).focus({ preventScroll: true });
  });
  for (const r of radios) r.addEventListener("change", () => r.checked && set(look(g, r.value as View)));

  root.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    const el = at(event, "pod") ?? at(event, "node");
    if (event.key === "Escape" && g.held !== null) {
      const i = g.held;
      set({ ...g, held: null, refused: null });
      chip(i).focus();
      return;
    }
    if (!step || !el) return;
    event.preventDefault();
    const all = [...el.parentElement!.children] as HTMLElement[];
    all[(all.indexOf(el) + step + all.length) % all.length].focus();
  });

  // Dragging, for a mouse or a pen only: on a touch screen it would fight with scrolling.
  let drag: { pod: number; x: number; y: number; ghost: HTMLElement | null } | null = null;
  tray.addEventListener("pointerdown", (event) => {
    dragged = false;
    const p = at(event, "pod");
    if (!p || event.button || event.pointerType === "touch" || !isReader(g)) return;
    const pod = Number(p.dataset.pod);
    if (g.view === "arrive" && pod !== current(g)) return;
    drag = { pod, x: event.clientX, y: event.clientY, ghost: null };
  });
  const under = (event: PointerEvent) => document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-node]") ?? null;
  const aim = (el: HTMLElement | null) => {
    for (const n of nodes.children) n.classList.toggle("pc-aim", n === el);
  };
  const move = (event: PointerEvent) => {
    if (!drag) return;
    if (!drag.ghost) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
      if (g.view === "all" && g.held !== drag.pod) set(take(g, drag.pod));
      drag.ghost = chip(drag.pod).cloneNode(true) as HTMLElement;
      drag.ghost.removeAttribute("data-pod");
      drag.ghost.classList.add("pc-carried");
      drag.ghost.setAttribute("aria-hidden", "true");
      root.append(drag.ghost);
    }
    event.preventDefault();
    const box = root.getBoundingClientRect();
    drag.ghost.style.translate = `${event.clientX - box.left + 8}px ${event.clientY - box.top + 8}px`;
    aim(under(event));
  };
  const drop = (event: PointerEvent) => {
    if (!drag) return;
    const { ghost } = drag;
    drag = null;
    if (!ghost) return;
    ghost.remove();
    aim(null);
    const on = event.type === "pointerup" ? under(event) : null;
    if (on && root.contains(on)) pressNode(on.dataset.node!, false);
    // The browser may send a click after the drop; it isn't a press.
    dragged = true;
    setTimeout(() => (dragged = false));
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", drop);
  window.addEventListener("pointercancel", drop);

  tray.innerHTML = chips(g).map(chipHtml).join("");
  for (const r of radios) r.disabled = false;
  draw();

  const STATES: Record<string, () => Game> = {
    arrive: () => look(g, "arrive"),
    all: () => look(g, "all"),
    least: () => look(g, "least"),
    most: () => look(g, "most"),
    sixth: () => look(g, "least", reordered("LeastAllocated", 6)),
    seventh: () => look(g, "least", reordered("LeastAllocated", 7)),
  };
  return {
    /** A view, a pod's moment in a replay, or one node's marks then: "least:web-1:spot-c". */
    apply(state) {
      const [view, pod, name] = state.split(":");
      if (!STATES[view]) return;
      const next = STATES[view]();
      const i = PODS.findIndex((p) => p.name === pod);
      const then = i < 0 ? next : { ...next, step: next.replay.order.indexOf(i) };
      set(name ? ask(then, name) : then);
    },
  };
});
