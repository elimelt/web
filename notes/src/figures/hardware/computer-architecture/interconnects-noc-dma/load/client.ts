import { define, enable, part } from "#lib/figure.ts";
import { arrows } from "../die/draw.ts";
import { board } from "../die/drag.ts";
import { loads } from "../die/model.ts";
import { gauge, parse, title } from "./render.ts";

define("noc-load", (root) => {
  const turned = part<HTMLInputElement>(root, "turned");
  const write = part<HTMLInputElement>(root, "write");
  const draw = () => {
    const l = loads(b.controllers, { turned: turned.checked, write: write.checked });
    part(root, "links").innerHTML = arrows(l);
    part(root, "gauge").innerHTML = gauge(l);
    root.querySelector("svg")!.setAttribute("aria-label", title(l));
  };
  const b = board(root, parse(root.dataset.start ?? "row").place, draw);
  enable(root);
  turned.addEventListener("change", draw);
  write.addEventListener("change", draw);
  return {
    apply(state) {
      const { place, how } = parse(state);
      turned.checked = !!how.turned;
      write.checked = !!how.write;
      b.set(place);
    },
  };
});
