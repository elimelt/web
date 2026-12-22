// Browser side of the Raft configuration quorums figure: ticking a cell adds
// or removes that server from a configuration, the buttons above the matrix
// pick the change method, and every change reruns the brute-force analysis and
// redraws the matrix and verdict.

import { lookup } from "../../shared/dom";
import { analyze, type Mode, type Setup } from "./model";
import { initialSetup, matrix, modes, verdict } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.raft-config-quorums");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  let setup: Setup = initialSetup({ mode: figure.dataset.mode });

  const draw = () => {
    const active = document.activeElement as HTMLInputElement | HTMLButtonElement | null;
    const focus = active && figure.contains(active) ? `${active.tagName}|${active.name}|${active.value}` : null;
    const a = analyze(setup);
    part("modes").innerHTML = modes(setup, true);
    part("matrix").innerHTML = matrix(a, true);
    part("verdict").innerHTML = verdict(a);
    if (focus) {
      const [tag, nm, value] = focus.split("|");
      const sel = tag === "BUTTON" ? `button[name="${nm}"][value="${value}"]` : `input[name="${nm}"]`;
      figure.querySelector<HTMLElement>(sel)?.focus();
    }
  };

  const onChange = (e: Event) => {
    const input = e.target as HTMLInputElement;
    const m = /^(c[012])-(\d)$/.exec(input.name ?? "");
    if (!m) return;
    const key = m[1] as "c0" | "c1" | "c2";
    const bit = 1 << Number(m[2]);
    setup = { ...setup, [key]: input.checked ? setup[key] | bit : setup[key] & ~bit };
    draw();
  };
  const onClick = (e: MouseEvent) => {
    const button = (e.target as Element).closest<HTMLButtonElement>('button[name="mode"]');
    if (!button || !figure.contains(button)) return;
    setup = { ...setup, mode: button.value as Mode };
    draw();
  };

  figure.addEventListener("change", onChange);
  figure.addEventListener("click", onClick);
  draw();
  return () => {
    figure.removeEventListener("change", onChange);
    figure.removeEventListener("click", onClick);
  };
}
