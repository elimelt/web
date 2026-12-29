import { define, enable, part } from "#lib/figure.ts";
import { arrows } from "../die/draw.ts";
import { board } from "../die/drag.ts";
import { PLACES, loads } from "../die/model.ts";
import { gauge, title } from "./render.ts";

define("noc-load", (root) => {
  const turned = part<HTMLInputElement>(root, "turned");
  const write = part<HTMLInputElement>(root, "write");
  const draw = () => {
    const l = loads(b.controllers, { turned: turned.checked, write: write.checked });
    part(root, "links").innerHTML = arrows(l);
    part(root, "gauge").innerHTML = gauge(l);
    root.querySelector("svg")!.setAttribute("aria-label", title(l));
  };
  const b = board(root, PLACES.row, draw);
  enable(root);
  turned.addEventListener("change", draw);
  write.addEventListener("change", draw);
  return {
    /** A placement, then "turned" and "write" where they apply: "row turned". */
    apply(state) {
      const [place, ...how] = state.split(" ");
      turned.checked = how.includes("turned");
      write.checked = how.includes("write");
      b.set(PLACES[place]);
    },
  };
});
