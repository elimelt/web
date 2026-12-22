// Browser side of the hop pipeline: each control edits its node or link, the
// event model reruns, and the chain, diagram and readout are redrawn.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { addHop, clonePath, DEFAULT_PATH, MAX_PACKETS, removeSwitch, simulate, type Path } from "./model";
import { axisHtml, chainHtml, readoutHtml, svgHtml } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.hop-pipeline");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  let path: Path = clonePath(DEFAULT_PATH);
  path.packets = Number(figure.dataset.packets) || path.packets;

  const draw = () => {
    const active = document.activeElement as HTMLElement | null;
    let key: string | null = null;
    if (active && figure.contains(active)) {
      const i = active.dataset.i;
      if (active instanceof HTMLSelectElement || active instanceof HTMLInputElement) key = `[name="${active.name}"]${i ? `[data-i="${i}"]` : ""}`;
      else if (active.dataset.act) key = `[data-act="${active.dataset.act}"]${i ? `[data-i="${i}"]` : ""}`;
    }
    const r = simulate(path);
    part("chain").innerHTML = chainHtml(path, r);
    part("svg").innerHTML = svgHtml(path, r);
    part("axis").innerHTML = axisHtml(r);
    part("readout").innerHTML = readoutHtml(path, r);
    if (key) {
      const el = figure.querySelector<HTMLElement>(key);
      if (el && !(el as HTMLButtonElement).disabled) el.focus();
      else figure.querySelector<HTMLElement>('[data-act="add"]:not(:disabled), select[name="rate"]')?.focus();
    }
  };
  const sched = frameScheduler(draw);

  const onChange = (event: Event) => {
    const el = event.target as HTMLSelectElement | HTMLInputElement;
    const i = Number(el.dataset.i);
    if (el.name === "rate" || el.name === "length") {
      path = clonePath(path);
      path.links[i][el.name] = Number(el.value);
    } else if (el.name === "bytes") {
      path = { ...clonePath(path), bytes: Number(el.value) };
    } else if (el.name === "packets") {
      const k = Math.round(Number(el.value));
      if (!Number.isFinite(k) || k < 1 || k > MAX_PACKETS) return;
      path = { ...clonePath(path), packets: k };
      // Typing into the number box: redraw everything but the box itself.
      const r = simulate(path);
      part("svg").innerHTML = svgHtml(path, r);
      part("axis").innerHTML = axisHtml(r);
      part("readout").innerHTML = readoutHtml(path, r);
      return;
    } else return;
    sched.schedule();
  };

  const onClick = (event: MouseEvent) => {
    const btn = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-act]");
    if (!btn) return;
    const i = Number(btn.dataset.i);
    if (btn.dataset.act === "mode") {
      path = clonePath(path);
      path.cut[i] = !path.cut[i];
    } else if (btn.dataset.act === "add") path = addHop(path);
    else if (btn.dataset.act === "remove") path = removeSwitch(path, i);
    sched.schedule();
  };

  figure.addEventListener("change", onChange);
  figure.addEventListener("input", onChange);
  figure.addEventListener("click", onClick);
  enableControls(figure);
  // Back and forward navigation can restore control values.
  const k = Number(figure.querySelector<HTMLInputElement>('input[name="packets"]')?.value);
  if (Number.isInteger(k) && k >= 1 && k <= MAX_PACKETS) path.packets = k;
  const size = Number(figure.querySelector<HTMLSelectElement>('select[name="bytes"]')?.value);
  if (size) path.bytes = size;
  draw();

  return () => {
    figure.removeEventListener("change", onChange);
    figure.removeEventListener("input", onChange);
    figure.removeEventListener("click", onClick);
    sched.cancel();
  };
}
