// Browser side: the rule and the two handles. A <Try> state is "rule", or "rule 18 45" with both angles.

import { define, enable, part } from "#lib/figure.ts";
import { move } from "./draw.ts";
import { clampAngle } from "./model.ts";
import { divided, OPENING, readout, scene, type Counted, type State } from "./render.ts";
import { steer } from "./steer.ts";

define("drf-shared-box", (root) => {
  const s: State = { rule: OPENING.rule, turn: [...OPENING.turn] };
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('button[name="rule"]')];
  const handles = [part(root, "h0"), part(root, "h1")];

  const draw = () => {
    const held = divided(s);
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.value === s.rule));
    part(root, "scene").innerHTML = scene(s);
    part(root, "readout").innerHTML = readout(s);
    handles.forEach((h, u) => move(h, u, held[u], s.turn[u]));
  };
  for (const b of buttons) {
    b.addEventListener("click", () => {
      s.rule = b.value as Counted;
      draw();
    });
  }
  handles.forEach((h, u) =>
    steer(part(root, "svg") as unknown as SVGSVGElement, h, u, () => s.turn[u], (degrees) => {
      s.turn[u] = degrees;
      draw();
    }),
  );
  enable(root);
  return {
    apply: (state) => {
      const [rule, a, b] = state.split(" ");
      s.rule = rule as Counted;
      if (b) s.turn = [clampAngle(Number(a)), clampAngle(Number(b))];
      draw();
    },
  };
});
