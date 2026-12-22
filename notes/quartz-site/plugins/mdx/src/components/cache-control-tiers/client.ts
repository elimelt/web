// Browser side of the cache-tier figure: every edit of the header, and the
// proxy's HTTPS switch, reruns the day of requests through the four tiers.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { RTT, SPEC, simulate } from "./model";
import { ignoredNote, originStats, requests, tiers, type View } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.cache-control-tiers");
  if (!figure) return () => {};
  const { part, input } = lookup(figure);
  const stack = part("tiers");
  const origin = part("origin");
  const ignored = part("ignored");
  const header = input("header");
  const chips = [...figure.querySelectorAll<HTMLButtonElement>('button[name="preset"]')];
  let https = false;

  const draw = () => {
    const v: View = { header: header.value, https };
    const res = simulate(v.header, requests(), { https, proxies: SPEC.proxies, rtt: RTT });
    stack.innerHTML = tiers(v, res);
    origin.innerHTML = originStats(res);
    ignored.innerHTML = ignoredNote(v.header);
    const box = stack.querySelector<HTMLInputElement>('input[name="https"]');
    if (box) box.disabled = false;
    for (const c of chips) c.setAttribute("aria-pressed", String(c.value === header.value.trim()));
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onInput = () => schedule();
  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="preset"]');
    if (!b) return;
    header.value = b.value;
    schedule();
  };
  const onChange = (event: Event) => {
    const box = event.target as HTMLInputElement;
    if (box.name !== "https") return;
    https = box.checked;
    draw();
    stack.querySelector<HTMLInputElement>('input[name="https"]')?.focus();
  };

  header.addEventListener("input", onInput);
  figure.addEventListener("click", onClick);
  stack.addEventListener("change", onChange);
  enableControls(figure);
  figure.dataset.live = "true";
  draw();

  return () => {
    header.removeEventListener("input", onInput);
    figure.removeEventListener("click", onClick);
    stack.removeEventListener("change", onChange);
    cancel();
  };
}
