// Browser side of the IVF probe figure. The build drew the default state; the
// script fetches the same recorded index data (about 73 KB) when the figure
// comes near the viewport, then recomputes on every control change.

import { enableControls, frameScheduler, lookup, whenVisible } from "../../shared/dom";
import { curveChart, listsChart, readout } from "./draw";
import { type Aggregate, curve, decode, DEFAULTS, type IvfData, maxHits, NPROBES, queryUser, type RawData } from "./model";

let cached: Promise<IvfData> | null = null;

export function mount(root: HTMLElement): () => void {
  const fig = root.querySelector<HTMLElement>("figure.ivf");
  if (!fig) return () => {};
  const { part, input, output } = lookup(fig);
  const slider = input("p");
  const s = { ...DEFAULTS };
  let d: IvfData | null = null;
  let alive = true;
  const curves = new Map<number, Aggregate[]>();
  const hits = new Map<number, number>();

  const draw = () => {
    if (!d) return;
    const p = NPROBES[s.p];
    const r = queryUser(d, s.user, p, s.k);
    let c = curves.get(s.k);
    if (!c) curves.set(s.k, (c = curve(d, s.k)));
    let h = hits.get(s.k);
    if (h === undefined) hits.set(s.k, (h = maxHits(d, s.k)));
    part("readout").innerHTML = readout(d, s, r, c[s.p]);
    part("lists").innerHTML = listsChart(d, s, r, h);
    part("curve").innerHTML = curveChart(d, s, c);
    output("p-out").textContent = `${p} of ${d.nlist}`;
    slider.setAttribute("aria-valuetext", `${p} of ${d.nlist} lists`);
    output("u-out").textContent = `${s.user + 1} of ${d.users}`;
    for (const b of fig.querySelectorAll<HTMLButtonElement>('button[name="k"]'))
      b.setAttribute("aria-pressed", String(Number(b.value) === s.k));
  };
  const frame = frameScheduler(draw);

  const onClick = (e: Event) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[name]");
    if (!b || !fig.contains(b) || b.disabled || !d) return;
    if (b.name === "k") s.k = Number(b.value);
    if (b.name === "user") s.user = (s.user + Number(b.value) + d.users) % d.users;
    frame.schedule();
  };
  const onInput = () => {
    s.p = Number(slider.value);
    frame.schedule();
  };

  const stopWatching = whenVisible(fig, (visible) => {
    if (!visible || d) return;
    stopWatching();
    cached ??= fetch(`${fig.dataset.base ?? ""}ivf-figure.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`${res.status}`);
        return res.json() as Promise<RawData>;
      })
      .then(decode);
    cached
      .then((data) => {
        if (!alive) return;
        d = data;
        enableControls(fig);
        fig.addEventListener("click", onClick);
        slider.addEventListener("input", onInput);
        frame.schedule();
      })
      .catch((err) => {
        cached = null;
        part("readout").insertAdjacentHTML("beforeend", `<p class="ivf-error">The index data didn't load (${(err as Error).message}).</p>`);
      });
  });

  return () => {
    alive = false;
    stopWatching();
    frame.cancel();
    fig.removeEventListener("click", onClick);
    slider.removeEventListener("input", onInput);
  };
}
