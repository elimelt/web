import { define, enable, part } from "#lib/figure.ts";
import { chainSvg, ringSvg } from "../die/draw.ts";
import { board } from "../die/drag.ts";
import { PLACES, chain, loads, ring } from "../die/model.ts";
import { said, title } from "./render.ts";

define("noc-ring", (root) => {
  const separate = part<HTMLInputElement>(root, "separate");
  const draw = () => {
    const r = ring(b.controllers);
    part(root, "links").innerHTML = r ? ringSvg(r, separate.checked) : chainSvg(chain(b.controllers, separate.checked));
    part(root, "said").innerHTML = said(r, separate.checked, loads(b.controllers, { turned: true }).most);
    root.querySelector("svg")!.setAttribute("aria-label", title(r, separate.checked));
  };
  const b = board(root, PLACES.edges, draw);
  enable(root);
  separate.addEventListener("change", draw);
  return {
    /** A placement, then "separate" where replies have their own buffers. */
    apply(state) {
      const [place, how] = state.split(" ");
      separate.checked = how === "separate";
      b.set(PLACES[place]);
    },
  };
});
