// Browser side of the ACK clock ladder. The reader holds ACKs by clicking
// them on the ladder (or with the arrow keys and Enter), changes the window
// or turns on delayed ACKs; each change reruns the simulation and redraws.

import { enableControls } from "../../shared/dom";
import { simulate, type Trace } from "./model";
import { initialState, reportHtml, STATUS, svg } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.ack-clock-ladder");
  if (!figure) return () => {};
  const plot = figure.querySelector<HTMLElement>('[data-part="plot"]')!;
  const statusEl = figure.querySelector<HTMLElement>('[data-part="status"]')!;
  const reportEl = figure.querySelector<HTMLElement>('[data-part="report"]')!;
  const select = figure.querySelector<HTMLSelectElement>('select[name="window"]')!;
  const delayed = figure.querySelector<HTMLInputElement>('input[name="delayed"]')!;
  const s = initialState();
  let trace: Trace = simulate(s.config);
  let refocus = false;

  const draw = (status?: string) => {
    trace = simulate(s.config);
    plot.innerHTML = svg(s, trace);
    reportEl.innerHTML = reportHtml(trace);
    const h = s.config.hold;
    statusEl.textContent =
      status ??
      (h
        ? `ACK${h[0] === h[1] ? ` ${h[0]}` : `s ${h[0]} to ${h[1]}`} held at the router (purple) and released together. Click a held ACK to let them all through.`
        : STATUS);
    if (refocus) {
      plot.querySelector<SVGGElement>(`[data-n="${s.focus}"]`)?.focus();
      refocus = false;
    }
  };

  const toggle = (n: number) => {
    const h = s.config.hold;
    if (!h) s.config.hold = [n, n];
    else if (n >= h[0] && n <= h[1]) s.config.hold = null;
    else s.config.hold = [Math.min(h[0], n), Math.max(h[1], n)];
    s.focus = n;
    refocus = true;
    draw();
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target as Element;
    const g = target.closest<SVGGElement>(".ack-clock-ladder-ack");
    if (g) return toggle(Number(g.dataset.n));
    const b = target.closest("button");
    if (b?.name === "clear") {
      s.config.hold = null;
      draw();
    }
  };

  const onKey = (event: KeyboardEvent) => {
    const g = (event.target as Element).closest?.<SVGGElement>(".ack-clock-ladder-ack");
    if (!g) return;
    const n = Number(g.dataset.n);
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      toggle(n);
      return;
    }
    const dir = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!dir) return;
    event.preventDefault();
    const all = [...plot.querySelectorAll<SVGGElement>(".ack-clock-ladder-ack")];
    const i = all.indexOf(g);
    const next = all[Math.max(0, Math.min(all.length - 1, i + dir))];
    g.setAttribute("tabindex", "-1");
    next.setAttribute("tabindex", "0");
    next.focus();
    s.focus = Number(next.dataset.n);
  };

  const onChange = (event: Event) => {
    const t = event.target as HTMLElement;
    if (t === select) s.config.window = Number(select.value);
    else if (t === delayed) s.config.delayed = delayed.checked;
    else return;
    // ACK numbers change with the window and the ACK policy, so a held run starts over.
    s.config.hold = null;
    draw();
  };

  figure.addEventListener("click", onClick);
  plot.addEventListener("keydown", onKey);
  figure.addEventListener("change", onChange);
  // Back and forward navigation can restore control values.
  s.config.window = Number(select.value) || 10;
  s.config.delayed = delayed.checked;
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    plot.removeEventListener("keydown", onKey);
    figure.removeEventListener("change", onChange);
  };
}
