// Browser side: four sliders and a checkbox set the state, everything is redrawn from it.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { OPENING, SHOWN, TIMES, parse, type State } from "./model.ts";
import { duration, rateSvg, strip, stripLabel, timeSvg, words } from "./render.ts";

define("yt-minutes", (root) => {
  const input = (name: string) => part<HTMLInputElement>(root, name);
  let state: State = OPENING;

  const draw = eachFrame(() => {
    state.videos.forEach((v, i) => {
      const svg = part(root, `strip${i}`);
      svg.innerHTML = strip(i, v);
      svg.setAttribute("aria-label", stripLabel(i, v));
      part<HTMLOutputElement>(root, `clicks-out${i}`).value = `${v.clicks} of ${SHOWN} times`;
      part<HTMLOutputElement>(root, `seconds-out${i}`).value = duration(v.seconds);
      input(`clicks${i}`).value = String(v.clicks);
      input(`seconds${i}`).value = String(TIMES.indexOf(v.seconds));
      input(`seconds${i}`).setAttribute("aria-valuetext", duration(v.seconds));
    });
    input("second").checked = state.second;
    const w = words(state);
    part(root, "rate").innerHTML = w.rate;
    part(root, "average").innerHTML = w.average;
    part(root, "output").innerHTML = w.output;
    part(root, "rate-svg").innerHTML = rateSvg(state);
    part(root, "time-svg").innerHTML = timeSvg(state);
  });

  root.addEventListener("input", () => {
    state = {
      videos: [0, 1].map((i) => ({ clicks: Number(input(`clicks${i}`).value), seconds: TIMES[Number(input(`seconds${i}`).value)] })) as State["videos"],
      second: input("second").checked,
    };
    draw();
  });
  enable(root);
  return {
    apply(text) {
      state = parse(text);
      draw();
    },
  };
});
