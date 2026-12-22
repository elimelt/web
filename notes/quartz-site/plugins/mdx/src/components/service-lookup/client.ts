// Browser side of the Service lookup figure: pick the Service to connect to and
// draw new random numbers for a new connection; both presets redraw from the model.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { cascadeHtml, cascadeReadout, iptablesHtml, nftHtml, walkReadout, type FigState } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.svl");
  if (!figure) return () => {};
  const s: FigState = JSON.parse(figure.dataset.state ?? "{}");
  const parts = lookup(figure);
  const again = parts.button("again");
  const readout = parts.part("readout");
  const cleanups: (() => void)[] = [];
  let draw: () => void;
  if (s.preset === "cascade") {
    const body = parts.part("body");
    draw = () => {
      body.innerHTML = cascadeHtml(s);
      readout.innerHTML = cascadeReadout(s);
    };
  } else {
    const ipt = parts.part("ipt"), nft = parts.part("nft");
    const select = figure.querySelector<HTMLSelectElement>("select[name=service]");
    if (!select) throw new Error("service select missing");
    draw = () => {
      ipt.innerHTML = iptablesHtml(s);
      nft.innerHTML = nftHtml(s);
      readout.innerHTML = walkReadout(s);
    };
    const onPick = () => {
      s.service = Number(select.value);
      sched.schedule();
    };
    select.addEventListener("change", onPick);
    cleanups.push(() => select.removeEventListener("change", onPick));
  }
  const sched = frameScheduler(() => draw());
  const onAgain = () => {
    s.seed = (s.seed * 1103515245 + 12345) >>> 0;
    sched.schedule();
  };
  again.addEventListener("click", onAgain);
  enableControls(figure);
  return () => {
    again.removeEventListener("click", onAgain);
    cleanups.forEach((f) => f());
    sched.cancel();
  };
}
