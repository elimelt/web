// Browser side of the Raft stepper. The page already holds the figure for its
// preset; this enables the controls and redraws after every step. Back pops a
// stack of earlier states, which the model's immutable steps make cheap.

import { prefersReducedMotion, whenVisible } from "../../shared/dom";
import { currentLeader, figure8Script, figure8Start, freeStart, nextEvent, startPreset, step, type Action, type Sim } from "./model";
import { clock, flight, logGrid, ring, safety, serverButtons, violations } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.rt");
  if (!figure) return () => {};
  const key = startPreset(figure.dataset.preset);
  const free = key !== "figure8";
  const part = (n: string) => figure.querySelector<HTMLElement>(`[data-part="${n}"]`);
  const bar = (n: string) => figure.querySelector<HTMLButtonElement>(`.rt-bar button[name="${n}"]`);
  const unsafeBox = figure.querySelector<HTMLInputElement>('input[name="unsafe"]');
  const preVoteBox = figure.querySelector<HTMLInputElement>('input[name="prevote"]');
  const clientBtn = figure.querySelector<HTMLButtonElement>('button[name="client"]');

  const fresh = (): Sim => (key === "figure8" ? figure8Start(!!unsafeBox?.checked) : freeStart(key, !!preVoteBox?.checked));
  let stack: Sim[] = [fresh()];
  let scriptPos: number[] = [0];
  let selected = key === "partition" ? Math.max(0, stack[0].servers.findIndex((v) => v.isolated)) : 0;
  let timer = 0;
  let visible = true;
  const cur = () => stack[stack.length - 1];

  const draw = () => {
    const s = cur();
    const active = document.activeElement as HTMLElement | null;
    const acts = [...figure.querySelectorAll<HTMLButtonElement>(".rt-acts button")];
    const focusSlot = active ? acts.indexOf(active as HTMLButtonElement) : -1;
    part("ring")!.innerHTML = ring(s, free ? selected : null);
    part("logs")!.innerHTML = logGrid(s);
    part("safety")!.innerHTML = safety(s);
    part("violations")!.innerHTML = violations(s);
    const pos = scriptPos[scriptPos.length - 1];
    part("headline")!.textContent = free || pos === 0 ? s.last : figure8Script[pos - 1].label;
    part("clock")!.textContent = free ? clock(s) : `step ${pos} of ${figure8Script.length}`;
    if (free) {
      part("servers")!.innerHTML = serverButtons(s, selected);
      part("flight")!.innerHTML = flight(s);
      for (const b of figure.querySelectorAll<HTMLButtonElement>("[data-part] button")) b.disabled = b.hasAttribute("data-locked");
      if (clientBtn) clientBtn.disabled = currentLeader(s) === null;
      bar("next")!.disabled = nextEvent(s) === null;
      if (focusSlot >= 0) figure.querySelectorAll<HTMLButtonElement>(".rt-acts button")[focusSlot]?.focus();
    } else {
      bar("next")!.disabled = pos >= figure8Script.length;
    }
    bar("back")!.disabled = stack.length < 2;
  };

  const push = (next: Sim, pos?: number) => {
    if (next === cur() && pos === undefined) return;
    stack.push(next);
    scriptPos.push(pos ?? scriptPos[scriptPos.length - 1]);
    if (stack.length > 400) {
      stack = stack.slice(-400);
      scriptPos = scriptPos.slice(-400);
    }
    draw();
  };

  const stop = () => {
    if (timer) clearInterval(timer);
    timer = 0;
    const p = bar("play");
    if (p) p.textContent = "Play";
  };
  const play = () => {
    if (timer) return stop();
    const p = bar("play");
    if (p) p.textContent = "Pause";
    timer = window.setInterval(
      () => {
        if (!visible) return;
        const next = step(cur(), { type: "next" });
        if (next === cur()) return stop();
        push(next);
      },
      prefersReducedMotion() ? 900 : 380,
    );
  };

  const reset = () => {
    stop();
    stack = [fresh()];
    scriptPos = [0];
    if (key === "partition") selected = Math.max(0, stack[0].servers.findIndex((v) => v.isolated));
    draw();
  };

  const onClick = (event: Event) => {
    const t = event.target as Element;
    const b = t.closest<HTMLButtonElement>("button");
    if (!b || b.disabled) return;
    if (b.closest(".rt-bar")) {
      if (b.name === "next") {
        if (free) push(step(cur(), { type: "next" }));
        else {
          const pos = scriptPos[scriptPos.length - 1];
          if (pos < figure8Script.length) push(figure8Script[pos].run(cur()), pos + 1);
        }
      } else if (b.name === "play") play();
      else if (b.name === "back" && stack.length > 1) {
        stack.pop();
        scriptPos.pop();
        draw();
      } else if (b.name === "reset") reset();
      return;
    }
    if (b.name === "client") {
      push(step(cur(), { type: "client" }));
      return;
    }
    if (b.dataset.pick !== undefined) {
      selected = Number(b.dataset.pick);
      draw();
      figure.querySelector<HTMLButtonElement>(`button[data-pick="${selected}"]`)?.focus();
      return;
    }
    if (b.dataset.msg !== undefined) {
      push(step(cur(), { type: b.dataset.act === "drop" ? "drop" : "deliver", id: Number(b.dataset.msg) }));
      return;
    }
    const act = b.dataset.act;
    if (act === "crash" || act === "restart" || act === "isolate" || act === "heal" || act === "timeout") {
      push(step(cur(), { type: act, server: selected } as Action));
    }
  };

  // Clicking a server in the diagram selects it.
  const onRing = (event: Event) => {
    if (!free) return;
    const g = (event.target as Element).closest<SVGGElement>("g[data-server]");
    if (!g) return;
    selected = Number(g.dataset.server);
    draw();
  };
  const onChange = (event: Event) => {
    if (event.target === unsafeBox || event.target === preVoteBox) reset();
  };
  const onSubmit = (event: Event) => event.preventDefault();

  figure.addEventListener("click", onClick);
  part("ring")!.addEventListener("click", onRing);
  figure.addEventListener("change", onChange);
  figure.addEventListener("submit", onSubmit);
  const unwatch = whenVisible(figure, (v) => {
    visible = v;
  });
  for (const el of figure.querySelectorAll<HTMLInputElement | HTMLButtonElement>(".rt-bar button, .rt-opts input")) el.disabled = false;
  draw();

  return () => {
    stop();
    unwatch();
    figure.removeEventListener("click", onClick);
    part("ring")?.removeEventListener("click", onRing);
    figure.removeEventListener("change", onChange);
    figure.removeEventListener("submit", onSubmit);
  };
}
