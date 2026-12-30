// Browser side: the slider picks a simulated rate, the button repeats all the estimates with new random numbers.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { RATES, estimates, type Estimate } from "./model.ts";
import { START, dots, view } from "./render.ts";

define("pb-rare-tilt", (root) => {
  const slider = part<HTMLInputElement>(root, "percent");
  let round = START.round;
  const known = new Map<string, Estimate[]>();
  const get = (percent: number): Estimate[] => {
    const key = `${round} ${percent}`;
    if (!known.has(key)) known.set(key, estimates(percent, round));
    return known.get(key)!;
  };

  const draw = () => {
    const percent = Number(slider.value);
    const v = view(percent, get(percent));
    part(root, "band").style.left = `${v.band}%`;
    part(root, "rate").textContent = v.percent;
    part(root, "spread").innerHTML = v.spread;
    part(root, "hold").textContent = v.hold;
    part(root, "useful").textContent = v.useful;
    part(root, "largest").innerHTML = v.largest;
    part(root, "runs").setAttribute("d", v.runs);
    slider.setAttribute("aria-valuetext", v.spoken);
  };
  const fill = (percent: number) => {
    root.querySelector(`[data-rate="${percent}"]`)!.innerHTML = dots(percent, get(percent));
  };

  enable(root);
  // A reload can bring back a slider position that isn't the drawn one.
  slider.value = `${START.percent}`;
  slider.addEventListener("input", eachFrame(draw));
  part(root, "again").addEventListener("click", () => {
    const mine = ++round;
    known.clear();
    draw();
    // A column a frame, about 400,000 runs each.
    const next = (i: number) => {
      if (i === RATES.length || mine !== round) return;
      fill(RATES[i]);
      requestAnimationFrame(() => next(i + 1));
    };
    next(0);
  });
  return {
    /** A simulated rate in percent. */
    apply(state) {
      slider.value = state;
      draw();
    },
  };
});
