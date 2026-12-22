// Browser side of the pipeline schedule builder: the − and + buttons in each
// device's row change how many forwards it runs before its first backward,
// and the "Use this order" buttons load GPipe's or 1F1B's counts; each change
// reruns the simulation. The static comparison has nothing to mount.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { presetWarmups } from "./model";
import { buildHtml, type BuildState } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.psch");
  if (!figure || figure.dataset.mode !== "build") return () => {};
  const b: BuildState = JSON.parse(figure.dataset.state ?? "{}");
  const host = lookup(figure).part("build");
  let refocus: string | null = null;

  const draw = () => {
    host.innerHTML = buildHtml(b, true);
    if (refocus) {
      const want = host.querySelector<HTMLButtonElement>(`button[name="${refocus}"]`);
      // A button that just became disabled cannot hold focus; keep focus in the same row.
      (want && !want.disabled ? want : host.querySelector<HTMLButtonElement>(`button[name="${refocus.replace(/-(dec|inc)-/, (_, d) => (d === "dec" ? "-inc-" : "-dec-"))}"]`))?.focus();
    }
    refocus = null;
  };
  const sched = frameScheduler(draw);

  const onClick = (event: MouseEvent) => {
    const btn = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!btn || !host.contains(btn)) return;
    const k = /^k-(dec|inc)-(\d+)$/.exec(btn.name);
    if (k) {
      const i = Number(k[2]);
      b.ks[i] = Math.min(b.m, Math.max(1, b.ks[i] + (k[1] === "inc" ? 1 : -1)));
    } else if (btn.name === "use-gpipe" || btn.name === "use-1f1b") {
      b.ks = presetWarmups(btn.name === "use-gpipe" ? "gpipe" : "1f1b", b.p, b.m);
    } else return;
    refocus = btn.name;
    sched.schedule();
  };

  host.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => {
    sched.cancel();
    host.removeEventListener("click", onClick);
  };
}
