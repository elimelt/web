// Browser side: numbers in the page columns are pressed to write that page at
// that moment, the red line is dragged, and recovery is worked out again.

import { define, enable, part } from "../../../../../lib/figure.ts";
import { STEPS, crash, tally, type Rules, type Tally } from "./model.ts";
import { OPENING, RULES, afterHtml, alive, stepsHtml, tallyHtml, verdict, type State } from "./render.ts";

define("crash-table", (root) => {
  const s: State = { writes: [...OPENING.writes], at: OPENING.at, rules: { ...OPENING.rules } };
  const steps = part(root, "steps");
  const known = new Map<string, Tally>();
  let shown = 0;
  let dragging = false;

  const tallied = (): Tally => {
    const key = JSON.stringify(s.rules);
    if (!known.has(key)) known.set(key, tally(s.rules));
    return known.get(key)!;
  };

  const draw = () => {
    // Rows are drawn anew, so the focused control is found again by its key.
    const key = root.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined;
    const o = crash(alive(s), s.rules);
    steps.innerHTML = stepsHtml(s, o, true);
    part(root, "after").innerHTML = afterHtml(o);
    const v = part(root, "verdict");
    v.textContent = verdict(s, o);
    v.classList.toggle("ct-bad", !o.right);
    part(root, "tally").innerHTML = tallyHtml(tallied(), s.rules, true);
    for (const r of RULES) part<HTMLInputElement>(root, r.id).checked = s.rules[r.id];
    root.classList.toggle("ct-dragging", dragging);
    if (key) root.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus({ preventScroll: true });
  };
  const move = (at: number) => {
    const to = Math.max(0, Math.min(STEPS.length, at));
    if (to === s.at) return;
    s.at = to;
    draw();
  };

  enable(root);
  draw();

  root.addEventListener("click", (event) => {
    const el = event.target as HTMLElement;
    const page = el.closest<HTMLElement>("button.ct-page");
    if (page) {
      const i = Number(page.dataset.step);
      s.writes[i] ^= Number(page.dataset.bit);
      // A write below the line can only happen if the power lasts that long.
      if (i >= s.at) s.at = i + 1;
      draw();
    } else if (el.closest(".ct-show")) {
      const { examples } = tallied();
      const writes = examples[shown++ % examples.length];
      s.at = writes.length;
      s.writes = STEPS.map((_, i) => writes[i] ?? 0);
      draw();
    } else if (el.closest(".ct-step th")) {
      move(Number(el.closest<HTMLElement>("[data-row]")!.dataset.row) + 1);
    }
  });
  root.addEventListener("change", (event) => {
    const { name, checked } = event.target as HTMLInputElement;
    s.rules[name as keyof Rules] = checked;
    shown = 0;
    draw();
  });
  root.addEventListener("keydown", (event) => {
    if (!(event.target as Element).matches(".ct-handle")) return;
    const to = { ArrowUp: s.at - 1, ArrowLeft: s.at - 1, ArrowDown: s.at + 1, ArrowRight: s.at + 1, Home: 0, End: STEPS.length }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    move(to);
  });
  // The line is drawn anew as it moves, so the table body holds the pointer.
  steps.addEventListener("pointerdown", (event) => {
    if (event.button || !(event.target as Element).closest(".ct-line")) return;
    event.preventDefault();
    dragging = true;
    steps.setPointerCapture(event.pointerId);
    draw();
    root.querySelector<HTMLElement>(".ct-handle")?.focus({ preventScroll: true });
  });
  steps.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    const rows = [...steps.querySelectorAll(".ct-step")].map((r) => r.getBoundingClientRect());
    move(rows.filter((r) => (r.top + r.bottom) / 2 < event.clientY).length);
  });
  const drop = () => {
    if (!dragging) return;
    dragging = false;
    draw();
  };
  steps.addEventListener("pointerup", drop);
  steps.addEventListener("pointercancel", drop);

  return {
    /** Page writes after each step before the crash, then the rules that are off: "0001 logFirst". */
    apply(state) {
      const [writes, ...off] = state.split(" ");
      s.at = writes.length;
      s.writes = STEPS.map((_, i) => Number(writes[i] ?? 0));
      for (const r of RULES) s.rules[r.id] = !off.includes(r.id);
      shown = 0;
      draw();
    },
  };
});
