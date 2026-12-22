// Browser side of the hazard diagram: every edit of the listing, and every
// click on a forwarding path (an arc in the diagram or its key above), parses
// and schedules the listing again and redraws the diagram and the summary.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { parse, schedule, type Forwarding } from "./model";
import { diagram, rowsFor, summary } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.hazard-diagram");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const area = figure.querySelector<HTMLTextAreaElement>('textarea[name="listing"]')!;
  const keys = { exmem: button("exmem"), memwb: button("memwb") };
  // back and forward navigation can restore the pressed state
  const f: Forwarding = { exmem: keys.exmem.getAttribute("aria-pressed") !== "false", memwb: keys.memwb.getAttribute("aria-pressed") !== "false" };

  const draw = () => {
    const listing = area.value;
    const rows = rowsFor(listing);
    if (area.rows !== rows) area.rows = rows;
    const p = parse(listing);
    const s = schedule(p.instrs, f);
    const scroll = part("diagram");
    const left = scroll.scrollLeft;
    scroll.innerHTML = diagram(p, s, rows);
    scroll.scrollLeft = left;
    part("summary").innerHTML = summary(p, s, f);
    keys.exmem.setAttribute("aria-pressed", String(f.exmem));
    keys.memwb.setAttribute("aria-pressed", String(f.memwb));
  };
  const { schedule: later, cancel } = frameScheduler(draw);

  const toggle = (key: keyof Forwarding) => {
    f[key] = !f[key];
    later();
  };
  const onClick = (event: MouseEvent) => {
    const target = event.target as Element;
    const key = target.closest("button")?.getAttribute("name") ?? target.closest(".hazard-diagram-arc")?.getAttribute("data-path");
    if (key === "exmem" || key === "memwb") toggle(key);
  };
  const onInput = () => later();
  // keep the listing's lines level with the diagram's rows when the
  // textarea scrolls vertically (it should not, since it grows with the text)
  const onScroll = () => {
    area.scrollTop = 0;
  };

  figure.addEventListener("click", onClick);
  area.addEventListener("input", onInput);
  area.addEventListener("scroll", onScroll);
  enableControls(figure);
  area.disabled = false; // enableControls covers inputs, buttons and selects only
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    area.removeEventListener("input", onInput);
    area.removeEventListener("scroll", onScroll);
    cancel();
  };
}
