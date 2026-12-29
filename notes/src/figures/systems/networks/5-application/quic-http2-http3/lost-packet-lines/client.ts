// Browser side: any packet can be the lost one, by pointer or arrow keys, and
// the server can send the responses mixed or one at a time.

import { define, enable, part } from "#lib/figure.ts";
import { TOTAL, moved, type Order } from "./model.ts";
import { START, blocksHtml, scoreHtml } from "./render.ts";

define("lost-packet-lines", (root) => {
  const s = { ...START };
  const buttons = (["mixed", "turn"] as Order[]).map((o) => part<HTMLButtonElement>(root, o));

  const draw = (focus = false) => {
    for (const lines of ["tcp", "quic"] as const) {
      part(root, lines).innerHTML = blocksHtml(lines, s);
      part(root, `${lines}-score`).innerHTML = scoreHtml(lines, s);
    }
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.name === s.order));
    if (focus) part(root, "tcp").querySelector<HTMLElement>('[tabindex="0"]')!.focus();
  };

  const onClick = (event: Event) => {
    const cell = (event.target as Element).closest<HTMLElement>("[data-i]");
    if (!cell) return;
    s.lost = Number(cell.dataset.i);
    draw(cell.hasAttribute("role"));
  };
  const onKey = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    s.lost = (s.lost + step + TOTAL) % TOTAL;
    draw(true);
  };

  enable(root);
  root.dataset.live = "";
  for (const lines of ["tcp", "quic"]) part(root, lines).addEventListener("click", onClick);
  part(root, "tcp").addEventListener("keydown", onKey);
  for (const b of buttons) {
    b.addEventListener("click", () => {
      // The packet that was lost stays lost, wherever it is sent now.
      const order = b.name as Order;
      s.lost = moved(s.order, order, s.lost);
      s.order = order;
      draw();
    });
  }
  return {
    /** "mixed:7" or "turn:7": the order, and the place on the wire of the lost packet. */
    apply(state) {
      const [order, lost] = state.split(":");
      s.order = order as Order;
      s.lost = Number(lost);
      draw();
    },
  };
});
