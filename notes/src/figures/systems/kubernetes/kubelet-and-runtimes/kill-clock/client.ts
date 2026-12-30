// Browser side: the kubelet looks once a period, from a moment the reader
// isn't told. A kill is noticed at the next look.

import { define, enable, part } from "#lib/figure.ts";
import { PERIOD, mean, wait } from "./model.ts";
import { at, dotsHtml } from "./render.ts";

define("kubelet-kill", (root) => {
  const kill = part<HTMLButtonElement>(root, "kill");
  const real = part(root, "real");
  const seen = part(root, "seen");
  const say = part(root, "say");
  const now = part(root, "now");
  const looks = part<HTMLInputElement>(root, "looks");
  const phase = performance.now() + Math.random() * PERIOD;
  const waits: number[] = [];
  let busy = false;

  const set = (el: HTMLElement, up: boolean) => {
    el.textContent = up ? "running" : "dead";
    el.classList.toggle("kk-dead", !up);
  };

  const onKill = () => {
    if (busy) return;
    busy = true;
    kill.setAttribute("aria-disabled", "true");
    const w = wait(performance.now(), phase);
    set(real, false);
    setTimeout(() => {
      set(seen, false);
      waits.push(w);
      part(root, "yours").innerHTML = dotsHtml(waits.slice(-60));
      const ms = Math.round(w);
      say.textContent = `Noticed after ${ms} ms.${waits.length > 2 ? ` Your ${waits.length} kills waited ${Math.round(mean(waits))} ms on average.` : ""}`;
      setTimeout(() => {
        // The next container is started, and looked at straight away.
        set(real, true);
        set(seen, true);
        busy = false;
        kill.removeAttribute("aria-disabled");
        // At a random moment, or a quick reader would always kill at the same distance from a look.
      }, 400 + Math.random() * PERIOD);
    }, w);
  };

  const slow = matchMedia("(prefers-reduced-motion: reduce)");
  const run = () => {
    now.hidden = !looks.checked;
    if (!looks.checked) return;
    const w = wait(performance.now(), phase);
    now.style.left = at(slow.matches ? Math.ceil(w / 250) * 250 : w);
    requestAnimationFrame(run);
  };

  enable(root);
  kill.addEventListener("click", onKill);
  looks.addEventListener("change", run);
  return {
    apply(state) {
      looks.checked = state === "looks";
      run();
    },
  };
});
