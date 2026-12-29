// Browser side: an exit and a kind of packet are chosen, and the path is drawn again.

import { define, enable, part } from "#lib/figure.ts";
import { EXITS, PACKETS, type Exit, type Packets } from "./model.ts";
import { stateHtml, verdict } from "./render.ts";

define("stack-exits", (root) => {
  const path = part(root, "path");
  let exit: Exit = "tc_drop";
  let packets: Packets = "plain";
  const apart = part<HTMLInputElement>(root, "apart");
  const draw = (focus = false) => {
    path.innerHTML = stateHtml(exit, packets, apart.checked, true);
    part(root, "verdict").innerHTML = verdict(exit, packets);
    for (const r of root.querySelectorAll<HTMLInputElement>("[name=packets]")) r.checked = r.value === packets;
    if (focus) path.querySelector<HTMLElement>(`[data-exit="${exit}"]`)?.focus();
  };
  enable(root);
  draw();
  path.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-exit]");
    if (!b) return;
    exit = b.dataset.exit as Exit;
    draw(true);
  });
  root.addEventListener("change", (event) => {
    if (event.target !== apart) packets = (event.target as HTMLInputElement).value as Packets;
    draw();
  });
  return {
    /** "exit packets", and "apart" for a program on another core: "recv plain apart". */
    apply(state) {
      const [e, p, where] = state.split(" ");
      if (EXITS.includes(e as Exit)) exit = e as Exit;
      if (PACKETS.includes(p as Packets)) packets = p as Packets;
      apart.checked = where === "apart";
      draw();
    },
  };
});
