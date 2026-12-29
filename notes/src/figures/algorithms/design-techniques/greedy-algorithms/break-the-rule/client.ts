// Browser side: jobs are dragged, stretched, added and removed; after every
// change all four rules run again.

import { define, enable, part } from "#lib/figure.ts";
import { HOURS, MOST, OPENING, PINNED, next, parse, shift, stretch, view, type Job, type Rule } from "./model.ts";
import { barClass, barLabel, height, keyHtml, pinsHtml, place, rowHtml, scoreText, statusHtml } from "./render.ts";

define("greedy-break", (root) => {
  const day = part(root, "day");
  const rows = part(root, "rows");
  const spare = part(root, "spare");
  const add = part<HTMLButtonElement>(root, "add");
  const rules = [...root.querySelectorAll<HTMLElement>("[data-rule]")];
  const pinned = "pins" in root.dataset;
  let { rule, jobs } = parse(pinned ? PINNED : OPENING);
  let held: { i: number; side?: "start" | "end"; x: number; from: Job } | null = null;
  let dragged = false;

  const bars = () => [...rows.querySelectorAll<HTMLElement>(".gb-bar")];

  const draw = () => {
    const v = view(jobs, rule);
    // The same elements are kept and changed, so a drag or the focus carries on.
    while (bars().length > jobs.length) bars().at(-1)!.parentElement!.remove();
    for (let i = bars().length; i < jobs.length; i++) spare.insertAdjacentHTML("beforebegin", rowHtml(v, i, true));
    bars().forEach((el, i) => {
      el.className = barClass(v, i) + (held?.i === i ? " gb-held" : "");
      el.setAttribute("style", place(jobs[i]));
      el.setAttribute("aria-label", barLabel(v, i));
      el.querySelector("b")!.textContent = String(v.keys[i]);
    });
    spare.hidden = jobs.length >= MOST;
    add.setAttribute("style", place(next(jobs)));
    day.setAttribute("style", height(jobs));
    part(root, "pins").innerHTML = pinned ? pinsHtml(v) : "";
    part(root, "status").innerHTML = statusHtml(v, pinned);
    part(root, "key").innerHTML = keyHtml(v);
    for (const el of rules) {
      const id = el.dataset.rule as Rule;
      const lost = v.score[id] < v.most;
      el.querySelector("small")!.textContent = scoreText(v.score[id], v.most);
      el.classList.toggle("gb-loses", lost);
      // A rule that has lost once is wrong, whatever it does next.
      if (lost) el.classList.add("gb-beaten");
      el.querySelector("input")!.checked = id === rule;
    }
  };
  const change = (i: number, job: Job) => {
    if (job[0] === jobs[i][0] && job[1] === jobs[i][1]) return;
    jobs = jobs.with(i, job);
    draw();
  };
  const insert = (job: Job) => {
    if (jobs.length >= MOST) return;
    jobs = [...jobs, job];
    draw();
  };
  const remove = (i: number) => {
    jobs = jobs.toSpliced(i, 1);
    draw();
    (bars()[Math.min(i, jobs.length - 1)] ?? add).focus();
  };
  const at = (event: Event) => {
    const row = (event.target as Element).closest(".gb-row");
    return row ? [...rows.children].indexOf(row) : -1;
  };
  const hour = () => rows.clientWidth / HOURS;

  day.addEventListener("pointerdown", (event) => {
    dragged = false;
    const target = event.target as HTMLElement;
    if (event.button || !target.closest(".gb-bar")) return;
    event.preventDefault();
    const i = at(event);
    held = { i, side: target.dataset.side as "start" | "end" | undefined, x: event.clientX, from: jobs[i] };
    dragged = true;
    day.setPointerCapture(event.pointerId);
    draw();
    bars()[i].focus({ preventScroll: true });
  });
  day.addEventListener("pointermove", (event) => {
    if (!held) return;
    const by = Math.round((event.clientX - held.x) / hour());
    change(held.i, held.side ? stretch(held.from, held.side, by) : shift(held.from, by));
  });
  const drop = () => {
    if (!held) return;
    held = null;
    draw();
  };
  day.addEventListener("pointerup", drop);
  day.addEventListener("pointercancel", drop);

  day.addEventListener("click", (event) => {
    const target = event.target as Element;
    if (target.closest(".gb-x")) return remove(at(event));
    if (target.closest(".gb-add")) return insert(next(jobs));
    // The click that ends a drag isn't one on an empty spot.
    if (dragged || target.closest(".gb-bar")) return;
    const start = Math.floor((event.clientX - rows.getBoundingClientRect().left) / hour());
    if (start >= 0 && start < HOURS) insert(shift([0, 2], start));
  });
  day.addEventListener("keydown", (event) => {
    if (!(event.target as Element).matches(".gb-bar")) return;
    const i = at(event);
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (by) change(i, event.shiftKey ? stretch(jobs[i], "end", by) : shift(jobs[i], by));
    else if (event.key === "Delete" || event.key === "Backspace") remove(i);
    else return;
    event.preventDefault();
  });
  root.addEventListener("change", (event) => {
    rule = (event.target as HTMLInputElement).value as Rule;
    draw();
  });

  enable(root);
  bars().forEach((el) => (el.tabIndex = 0));
  draw();
  return {
    apply(state) {
      ({ rule, jobs } = parse(state));
      draw();
    },
  };
});
