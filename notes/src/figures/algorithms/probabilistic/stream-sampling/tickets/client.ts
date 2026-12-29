// Browser side: the ticket, the number kept and the random numbers can change.
// A mouse can also pull the line itself up or down.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { count } from "#lib/format.ts";
import { type Ticket, below, draw as drawTickets, sample } from "./model.ts";
import { HEIGHT, SEED, STOPS, START, WIDTH, dotsPath, keptPath, linePath, marksHtml, readHtml, split, uAt, viewsAt } from "./render.ts";

define("ticket-line", (root) => {
  const slider = part<HTMLInputElement>(root, "size");
  const plot = part(root, "plot");
  const kinds = [...root.querySelectorAll<HTMLInputElement>('[name="ticket"]')];
  let seed = SEED;
  let k = START;
  let drawn: ReturnType<typeof drawTickets> | undefined;
  // Sorting 40,000 tickets twice waits until someone touches the figure.
  const tickets = () => (drawn ??= drawTickets(seed));
  const kind = () => kinds.find((r) => r.checked)!.value as Ticket;

  const show = eachFrame(() => {
    const d = tickets();
    const s = sample(d, kind(), k);
    const { lucky, sure } = split(s, kind());
    part(root, "lucky").setAttribute("d", keptPath(d, lucky));
    part(root, "sure").setAttribute("d", keptPath(d, sure));
    root.classList.toggle("tk-many", k > 1000);
    for (const name of ["line", "back"]) part(root, name).setAttribute("d", linePath(kind(), s.t));
    part(root, "marks").innerHTML = marksHtml(kind(), s);
    part(root, "read").innerHTML = readHtml(kind(), k, s);
    part<HTMLOutputElement>(root, "k").value = count(k);
    slider.setAttribute("aria-valuetext", count(k));
  });
  const toSlider = () => {
    slider.value = String(STOPS.reduce((best, stop, i) => (Math.abs(Math.log(stop / k)) < Math.abs(Math.log(STOPS[best] / k)) ? i : best), 0));
  };

  const pull = (event: PointerEvent) => {
    const box = plot.getBoundingClientRect();
    const u = uAt(((event.clientY - box.top) / box.height) * HEIGHT);
    const w = kind() === "plain" ? 1 : viewsAt(((event.clientX - box.left) / box.width) * WIDTH);
    k = Math.max(STOPS[0], Math.min(STOPS.at(-1)!, below(tickets(), kind(), u / w)));
    toSlider();
    show();
  };

  enable(root);
  for (const r of kinds) r.addEventListener("change", show);
  slider.addEventListener("input", () => {
    k = STOPS[Number(slider.value)];
    show();
  });
  part(root, "again").addEventListener("click", () => {
    seed++;
    drawn = undefined;
    part(root, "all").setAttribute("d", dotsPath(tickets()));
    show();
  });
  plot.addEventListener("pointerdown", (event) => {
    // A finger on the plot scrolls the page; phones have the slider.
    if (event.pointerType === "touch" || event.button) return;
    event.preventDefault();
    plot.setPointerCapture(event.pointerId);
    pull(event);
  });
  plot.addEventListener("pointermove", (event) => {
    if (plot.hasPointerCapture(event.pointerId)) pull(event);
  });

  return {
    /** "plain" or "weighted", with a number to keep after it if that matters. */
    apply(state) {
      const [which, keep] = state.split(" ");
      for (const r of kinds) r.checked = r.value === which;
      if (keep) k = Number(keep);
      toSlider();
      show();
    },
    target: () => plot,
  };
});
