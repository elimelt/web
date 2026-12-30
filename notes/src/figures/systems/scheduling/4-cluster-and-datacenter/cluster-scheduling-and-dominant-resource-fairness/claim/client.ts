// Browser side: one handle, two rules. A <Try> state is "rule", or "rule 56" with the claim's angle.

import { define, enable, part } from "#lib/figure.ts";
import { move } from "../shared-box/draw.ts";
import { clampAngle } from "../shared-box/model.ts";
import { steer } from "../shared-box/steer.ts";
import { curve, granted, opening, readout, scene, TRUE_ANGLE, type Rule } from "./render.ts";

define("drf-claim", (root) => {
  const s = opening();
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('button[name="rule"]')];
  const handle = part(root, "h1");

  const draw = () => {
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.value === s.rule));
    part(root, "scene").innerHTML = scene(s);
    part(root, "readout").innerHTML = readout(s);
    part(root, "curve").innerHTML = curve(s);
    move(handle, 1, granted(s)[1], s.claim);
  };
  const claim = (degrees: number) => {
    // The truth is easy to land on, because it is what the claims are compared with.
    s.claim = Math.abs(degrees - TRUE_ANGLE) < 1 ? TRUE_ANGLE : degrees;
  };
  for (const b of buttons) {
    b.addEventListener("click", () => {
      s.rule = b.value as Rule;
      draw();
    });
  }
  steer(part(root, "svg") as unknown as SVGSVGElement, handle, 1, () => s.claim, (degrees) => {
    claim(degrees);
    draw();
  });
  enable(root);
  return {
    apply: (state) => {
      const [rule, degrees] = state.split(" ");
      if (degrees) s.claim = clampAngle(Number(degrees));
      s.rule = rule as Rule;
      draw();
    },
  };
});
