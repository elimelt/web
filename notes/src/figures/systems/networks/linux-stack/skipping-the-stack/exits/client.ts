// Browser side: an exit and a kind of packet are chosen, and the path is drawn again.

import { define, enable, part } from "#lib/figure.ts";
import { EXITS, PACKETS, type Exit, type Packets } from "./model.ts";
import { stateHtml, verdict } from "./render.ts";

define("stack-exits", (root) => {
  const path = part(root, "path");
  let exit: Exit = "tc_drop";
  let packets: Packets = "plain";
  const draw = (focus = false) => {
    path.innerHTML = stateHtml(exit, packets, true);
    part(root, "verdict").innerHTML = verdict(exit, packets);
    path.classList.toggle("se-other", packets !== "plain");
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
    packets = (event.target as HTMLInputElement).value as Packets;
    draw();
  });
  return {
    /** "exit packets": "tc_drop fragments". */
    apply(state) {
      const [e, p] = state.split(" ");
      if (EXITS.includes(e as Exit)) exit = e as Exit;
      if (PACKETS.includes(p as Packets)) packets = p as Packets;
      draw();
    },
  };
});
