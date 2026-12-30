import { define, enable, part } from "#lib/figure.ts";
import { SUM, edit, receive, state, take, word, type Hand, type State } from "./model.ts";
import { back, captions, changed, digits, shown, verdict, wrong } from "./render.ts";

define("udp-bytes", (root) => {
  const grid = part(root, "bytes");
  const boxes = [...grid.querySelectorAll<HTMLInputElement>("input")];
  const caps = [...grid.querySelectorAll<HTMLElement>("[data-cap]")];
  const hands = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const sockets = [...part(root, "sockets").children];
  let s: State = state(root.dataset.state ?? "sent");
  const at = (box: HTMLInputElement) => Number(box.dataset.at);

  /** Leaves the box being typed in alone until its number is whole. */
  const draw = (typing?: HTMLInputElement) => {
    const r = receive(s.packet), c = captions(s.packet);
    for (const b of boxes) {
      const i = at(b);
      if (b !== typing) b.value = shown(s.packet, i);
      b.classList.toggle("ub-changed", i !== SUM && changed(s.packet, i));
      if (i === SUM) {
        b.readOnly = s.hand === "sender";
        b.classList.toggle("ub-changed", s.hand === "wire" && changed(s.packet, i));
        b.classList.toggle("ub-wrong", wrong(s.packet));
      }
    }
    for (const e of caps) e.textContent = c[Number(e.dataset.cap)];
    for (const h of hands) h.checked = h.value === s.hand;
    sockets.forEach((li, i) => li.classList.toggle("ub-got", r.to === i));
    part(root, "verdict").innerHTML = verdict(s.packet, r);
    part(root, "back").textContent = back(s.packet, r);
  };
  const set = (b: HTMLInputElement, text: string) => {
    const v = parseInt(text || "0", 16);
    s = edit(s, at(b), digits(at(b)) === 4 ? v : v << 8);
  };

  grid.addEventListener("input", (event) => {
    const b = event.target as HTMLInputElement;
    const clean = b.value.toLowerCase().replace(/[^0-9a-f]/g, "");
    if (clean !== b.value) b.value = clean;
    if (clean.length === digits(at(b))) {
      set(b, clean);
      draw(b);
    }
  });
  grid.addEventListener("focusout", (event) => {
    const b = event.target as HTMLInputElement;
    if (b.readOnly) return;
    if (b.value.length < digits(at(b)) && b.value) set(b, b.value);
    draw();
  });
  grid.addEventListener("focusin", (event) => (event.target as HTMLInputElement).select());
  grid.addEventListener("keydown", (event) => {
    const b = event.target as HTMLInputElement;
    if (event.key === "Enter") {
      if (b.value && !b.readOnly) set(b, b.value);
      draw();
    }
    const step = { ArrowUp: 1, ArrowDown: -1 }[event.key];
    if (!step || b.readOnly) return;
    event.preventDefault();
    const max = 16 ** digits(at(b));
    const now = digits(at(b)) === 4 ? word(s.packet, at(b)) : s.packet[at(b)];
    set(b, ((now + step + max) % max).toString(16));
    draw();
  });
  root.addEventListener("change", (event) => {
    const h = event.target as HTMLInputElement;
    if (h.type !== "radio") return;
    s = take(s, h.value as Hand);
    draw();
  });
  enable(root);
  return {
    apply(which) {
      s = state(which);
      draw();
    },
  };
});
