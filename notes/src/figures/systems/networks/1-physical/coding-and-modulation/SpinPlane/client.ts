// Browser side: three settings, one redraw a frame.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import type { Size } from "./model.ts";
import { bitsText, misread, plane, snrText, turnText, type State } from "./render.ts";

define("spin-plane", (root) => {
  const snr = part<HTMLInputElement>(root, "snr");
  const turn = part<HTMLInputElement>(root, "turn");
  const sizes = [...root.querySelectorAll<HTMLInputElement>('[name="size"]')];

  const draw = eachFrame(() => {
    const s: State = { m: Number(sizes.find((r) => r.checked)!.value) as Size, snr: Number(snr.value), turn: Number(turn.value) };
    part(root, "plane").innerHTML = plane(s);
    part(root, "count").innerHTML = misread(s);
    part(root, "bits").textContent = bitsText(s.m);
    part(root, "snrtext").textContent = snrText(s.snr);
    part(root, "turntext").textContent = turnText(s.turn);
    snr.setAttribute("aria-valuetext", snrText(s.snr));
    turn.setAttribute("aria-valuetext", turnText(s.turn));
  });
  root.addEventListener("input", draw);
  enable(root);

  return {
    /** "64 18 0": points, dB, degrees. */
    apply(state) {
      const [m, db, degrees] = state.split(" ");
      for (const r of sizes) r.checked = r.value === m;
      snr.value = db;
      turn.value = degrees;
      draw();
    },
  };
});
