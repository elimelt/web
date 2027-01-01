// Browser side: the limit is a slider, or Linux's; the link and the card are chosen.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { START, STEPS, WINDOW, bytesAt, result, state, stepOf, type State } from "./model.ts";
import { centreSvg, flagStyle, limitText, markHtml, ringSvg, saysHtml, speak, wireSvg } from "./render.ts";

define("way-out-ring", (root) => {
  let now: State = { ...START };
  const limit = part<HTMLInputElement>(root, "limit");
  const linux = part<HTMLButtonElement>(root, "linux");
  const rate = part<HTMLSelectElement>(root, "rate");
  const report = part<HTMLSelectElement>(root, "report");
  const flag = part(root, "flag");

  const draw = eachFrame(() => {
    const r = result(now);
    part(root, "ring").innerHTML = ringSvg(r);
    part(root, "centre").innerHTML = centreSvg(r);
    part(root, "wire").innerHTML = wireSvg(r);
    part(root, "says").innerHTML = saysHtml(now, r);
    part(root, "amount").textContent = limitText(now, r);
    flag.innerHTML = markHtml(r);
    flag.style.cssText = flagStyle(r);
    flag.classList.toggle("wr-off", r.wait > WINDOW);
    limit.setAttribute("aria-valuetext", speak(now, r));
    linux.setAttribute("aria-pressed", String(now.limit === "linux"));
    if (now.limit !== bytesAt(Number(limit.value))) limit.value = String(now.limit === "ring" ? STEPS : stepOf(r.limit));
    rate.value = String(now.rate);
    report.value = String(now.report);
  });
  const set = (next: Partial<State>) => {
    const { rate, report, limit } = now;
    now = { from: undefined, ...now, ...next };
    // Linux goes on from the limit it had; anything else forgets it.
    if (!("from" in next)) now.from = limit === "linux" && now.limit === "linux" ? { rate, report } : undefined;
    draw();
  };

  limit.addEventListener("input", () => set({ limit: bytesAt(Number(limit.value)) }));
  linux.addEventListener("click", () => set({ limit: now.limit === "linux" ? "ring" : "linux" }));
  rate.addEventListener("change", () => set({ rate: Number(rate.value) }));
  report.addEventListener("change", () => set({ report: Number(report.value) }));

  enable(root);
  rate.disabled = report.disabled = false;
  return { apply: (words) => set({ from: undefined, ...state(words) }), target: () => part(root, "ring").closest("svg") };
});
