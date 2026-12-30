// Browser side: each noise level is a handle to drag or to move with the arrow
// keys. Both sets of 300 walks are run again for every new place.
import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { SIGMAS } from "../model.ts";
import { LABELLED, START, along, ends, handles, levelAt, plan, samples, sigmaText, tally, title, type Plan } from "./render.ts";

define("diffusion-steps", (root) => {
  const axis = part(root, "axis");
  const box = part(root, "handles");
  const again = part<HTMLButtonElement>(root, "again");
  let at: Plan = START;
  let held = -1;

  const run = eachFrame(() => {
    ends(at).forEach((end, i) => {
      part(root, `end${i}`).innerHTML = samples(end);
      part(root, `tally${i}`).textContent = tally(end);
    });
  });
  const show = (next: Plan) => {
    at = next;
    box.innerHTML = handles(at);
    part(root, "title").textContent = title(at);
    again.hidden = String(at) === String(START);
    run();
  };
  /** Moves one handle, never past its neighbours. */
  const move = (i: number, t: number) => {
    const lowest = i + 1 < at.length ? at[i + 1] + 1 : 0;
    const highest = i ? at[i - 1] - 1 : SIGMAS.length - 1;
    at = at.with(i, Math.max(lowest, Math.min(highest, t)));
    const handle = box.children[i] as HTMLElement;
    const text = sigmaText(SIGMAS[at[i]]);
    handle.style.left = `${along(SIGMAS[at[i]])}%`;
    handle.setAttribute("aria-valuenow", text);
    if (at.length <= LABELLED) handle.firstElementChild!.textContent = text;
    again.hidden = String(at) === String(START);
    run();
  };
  const which = (event: Event) => Number((event.target as Element).closest<HTMLElement>("[data-step]")?.dataset.step ?? -1);

  enable(root);
  box.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    held = which(event);
    if (held >= 0) box.setPointerCapture(event.pointerId);
  });
  box.addEventListener("pointermove", (event) => {
    if (held < 0) return;
    const r = axis.getBoundingClientRect();
    move(held, levelAt(((event.clientX - r.left) / r.width) * 100));
  });
  for (const type of ["pointerup", "pointercancel"]) box.addEventListener(type, () => (held = -1));
  box.addEventListener("keydown", (event) => {
    const by = { ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1, ArrowUp: -1 }[event.key];
    const i = which(event);
    if (!by || i < 0) return;
    event.preventDefault();
    const t = levelAt(along(SIGMAS[at[i]]) + 2 * by);
    move(i, t === at[i] ? t - by : t);
  });
  again.addEventListener("click", () => {
    show(START);
    (box.firstElementChild as HTMLElement).focus();
  });
  return {
    /** "even 10", or the levels themselves: "157 1 0.3". */
    apply(what) {
      show(plan(what));
    },
  };
});
