// Browser side: an arrow's end dragged to another process, or moved with the
// arrow keys, and slots emptied and filled again.

import { define, part } from "#lib/figure.ts";
import { accounts, parse, type State } from "./model.ts";
import { bodyHtml, sentence } from "./render.ts";

define("vmi-accounts", (root) => {
  const body = part(root, "body");
  const said = part(root, "said");
  let state: State = parse("12340 111");
  let held: number | null = null;

  const draw = () => {
    const focus = document.activeElement as HTMLElement | null;
    const back = focus && body.contains(focus) ? (focus.dataset.from ? `[data-from="${focus.dataset.from}"]` : `[data-slot="${focus.dataset.slot}"]`) : null;
    const a = accounts(state);
    body.innerHTML = bodyHtml(state, a, true);
    const text = sentence(a);
    if (said.innerHTML !== text) said.innerHTML = text;
    if (back) body.querySelector<HTMLElement>(back)?.focus({ preventScroll: true });
  };
  const aim = (from: number, to: number) => {
    if (state.aim[from] === to) return;
    state.aim[from] = to;
    draw();
  };

  body.addEventListener("pointerdown", (event) => {
    const row = (event.target as Element).closest<HTMLElement>(".va-head")?.parentElement;
    if (!row || event.button) return;
    // Two arrows that end on one process have ends that overlap: take the nearer.
    const off = (head: HTMLElement) => {
      const r = head.getBoundingClientRect();
      return Math.abs(r.left + r.width / 2 - event.clientX);
    };
    const [head] = [...row.querySelectorAll<HTMLElement>(".va-head")].sort((a, b) => off(a) - off(b));
    event.preventDefault();
    held = Number(head.dataset.from);
    // The arrows are drawn again on every move, so the box holds the pointer.
    body.setPointerCapture(event.pointerId);
    head.focus({ preventScroll: true });
  });
  body.addEventListener("pointermove", (event) => {
    if (held === null) return;
    const r = body.getBoundingClientRect();
    aim(held, Math.max(0, Math.min(4, Math.floor(((event.clientX - r.left) / r.width) * 5))));
  });
  for (const end of ["pointerup", "pointercancel"]) body.addEventListener(end, () => (held = null));
  body.addEventListener("keydown", (event) => {
    const head = (event.target as Element).closest<HTMLElement>(".va-head");
    if (!head) return;
    const now = Number(head.getAttribute("aria-valuenow"));
    const to = { ArrowLeft: now - 1, ArrowDown: now - 1, ArrowRight: now + 1, ArrowUp: now + 1, Home: 0, End: 4 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    aim(Number(head.dataset.from), Math.max(0, Math.min(4, to)));
  });
  body.addEventListener("click", (event) => {
    const slot = (event.target as Element).closest<HTMLElement>("[data-slot]");
    if (!slot) return;
    const i = Number(slot.dataset.slot);
    state.slots[i] = !state.slots[i];
    draw();
  });

  draw();
  return {
    apply(text) {
      state = parse(text);
      draw();
    },
  };
});
