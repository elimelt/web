// Browser side: pick the round trip, or watch the five loads at true speed.

import { define, enable, part } from "#lib/figure.ts";
import { KINDS, load, RTTS, rowsHtml, seconds, SPAN, type Rtt } from "./render.ts";

define("http-loads", (root) => {
  const rows = part(root, "rows");
  const play = part<HTMLButtonElement>(root, "play");
  const label = play.textContent;
  let rtt: Rtt = "100";
  let frame = 0;

  const show = (ms: number) => {
    KINDS.forEach(([kind], i) => {
      const li = rows.children[i] as HTMLElement;
      const all = load(rtt, kind).ms;
      const at = Math.min(ms, all);
      li.querySelector("[data-ms]")!.textContent = seconds(at);
      li.classList.toggle("hl-busy", ms < all);
      const cut = ms >= all ? 0 : Math.max(0, 1 - at / Number(rtt) / SPAN) * 100;
      li.querySelector<HTMLElement>(".hl-bars")!.style.clipPath = `inset(0 ${cut}% 0 0)`;
    });
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    play.textContent = label;
    show(Infinity);
  };
  const run = () => {
    const began = performance.now();
    const last = Math.max(...KINDS.map(([k]) => load(rtt, k).ms));
    play.textContent = "Stop";
    const tick = () => {
      const ms = performance.now() - began;
      if (ms >= last) return stop();
      show(ms);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  };
  const set = (r: Rtt) => {
    rtt = r;
    root.querySelector<HTMLInputElement>(`input[value="${r}"]`)!.checked = true;
    rows.innerHTML = rowsHtml(r);
    stop();
  };
  root.addEventListener("change", (event) => set((event.target as HTMLInputElement).value as Rtt));
  play.addEventListener("click", () => (frame ? stop() : run()));
  enable(root);
  return {
    apply(state) {
      if ((RTTS as readonly string[]).includes(state)) set(state as Rtt);
    },
  };
});
