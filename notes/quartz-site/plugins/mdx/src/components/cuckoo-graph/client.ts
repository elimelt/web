// Browser side of the cuckoo graph: the reader inserts keys one at a time (or
// eight), deletes the key in a slot, or rehashes; each successful insertion's
// eviction walk is stepped through on the graph.

import { frameScheduler, prefersReducedMotion } from "../../shared/dom";
import { empty, ends, insert, opening, rehash, remove, type Move, type Table } from "./model";
import { describeInsert, describeSlot, OPENING, plainView, stats, svg, type View } from "./render";

const STEP_MS = 420;

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.cuckoo-graph");
  if (!figure) return () => {};
  const plot = figure.querySelector<HTMLElement>('[data-part="plot"]')!;
  const form = figure.querySelector<HTMLFormElement>('[data-part="form"]')!;
  const status = figure.querySelector<HTMLElement>('[data-part="status"]')!;
  const statsEl = figure.querySelector<HTMLElement>('[data-part="stats"]')!;
  const keyInput = form.querySelector<HTMLInputElement>('input[name="key"]')!;
  const nextBtn = form.querySelector<HTMLButtonElement>('button[name="next"]')!;
  let seed = 1;
  let t: Table = opening(OPENING, seed);
  let counter = OPENING + 1;
  let view: View = plainView(t, 0, false);
  let before: (string | null)[] | null = null;
  let timer = 0;
  let focusSlot = false;

  const draw = () => {
    const keepFocus = focusSlot;
    plot.innerHTML = svg(t, view);
    statsEl.innerHTML = stats(t);
    while (t.keys.includes(`k${counter}`)) counter++;
    nextBtn.textContent = `Insert k${counter}`;
    if (keepFocus) plot.querySelector<SVGRectElement>(`.cuckoo-graph-slot[data-v="${view.cursor}"]`)?.focus({ preventScroll: true });
    focusSlot = keepFocus;
  };
  const frame = frameScheduler(draw);

  const stopAnim = () => {
    clearTimeout(timer);
    timer = 0;
    before = null;
  };
  /** Occupancy after the first s moves of an insertion, starting from the table before it. */
  const slotsAfter = (start: (string | null)[], moves: Move[], s: number) => {
    const out = start.slice();
    for (const mv of moves.slice(0, s)) out[mv.to] = mv.key;
    return out;
  };
  const animate = (start: (string | null)[], moves: Move[]) => {
    stopAnim();
    if (prefersReducedMotion() || moves.length < 2) {
      view = { ...view, slots: t.slots, moves, shown: moves.length };
      frame.schedule();
      return;
    }
    before = start;
    let s = 1;
    const tick = () => {
      view = { ...view, slots: s >= moves.length ? t.slots : slotsAfter(start, moves, s), moves, shown: s };
      frame.schedule();
      if (s < moves.length) {
        s++;
        timer = window.setTimeout(tick, STEP_MS);
      } else before = null;
    };
    tick();
  };

  const doInsert = (key: string) => {
    stopAnim();
    const start = t.slots.slice();
    const r = insert(t, key);
    t = r.table;
    view = { ...plainView(t, view.cursor), selected: r.ok ? null : key };
    status.textContent = describeInsert(t, key, r.ok, r.moves);
    if (r.ok) animate(start, r.moves);
    else frame.schedule();
  };

  const onSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    const key = keyInput.value.trim();
    if (!key) return;
    doInsert(key);
    keyInput.value = "";
  };
  const onButton = (event: MouseEvent) => {
    const b = (event.target as Element).closest("button");
    if (!b || b.type === "submit") return;
    stopAnim();
    if (b.name === "next") return doInsert(`k${counter}`);
    if (b.name === "eight") {
      let evicting = 0;
      let failed = 0;
      const first = counter;
      for (let i = 0; i < 8; i++) {
        while (t.keys.includes(`k${counter}`)) counter++;
        const r = insert(t, `k${counter}`);
        t = r.table;
        if (!r.ok) failed++;
        else if (r.moves.length > 1) evicting++;
        counter++;
      }
      status.textContent = `Inserted k${first} to k${counter - 1}: ${evicting} needed evictions, ${failed} could not be placed.`;
    } else if (b.name === "rehash") {
      seed += 1;
      t = rehash(t, seed);
      status.textContent = `New hash functions; all ${t.keys.length} keys inserted again in order${t.unplaced.length ? `, and ${t.unplaced.length} could not be placed` : ", all placed"}.`;
    } else if (b.name === "clear") {
      t = empty(seed);
      counter = 1;
      status.textContent = "Empty tables.";
    } else return;
    view = plainView(t, view.cursor);
    frame.schedule();
  };

  const select = (v: number) => {
    const key = t.slots[v];
    view = { ...plainView(t, v), selected: key, moves: before ? [] : view.moves, shown: before ? 0 : view.shown };
    stopAnim();
    status.textContent = describeSlot(t, v, key);
    frame.schedule();
  };
  const onClick = (event: MouseEvent) => {
    const r = (event.target as Element).closest(".cuckoo-graph-slot");
    if (!r) return;
    focusSlot = true;
    select(Number(r.getAttribute("data-v")));
  };
  const onKey = (event: KeyboardEvent) => {
    const r = (event.target as Element).closest(".cuckoo-graph-slot");
    if (!r) return;
    const m = t.m;
    const v = Number(r.getAttribute("data-v"));
    const col = v % m;
    const row = v < m ? 0 : 1;
    let next: number | null = null;
    if (event.key === "ArrowLeft") next = row * m + Math.max(0, col - 1);
    else if (event.key === "ArrowRight") next = row * m + Math.min(m - 1, col + 1);
    else if (event.key === "ArrowUp" || event.key === "ArrowDown") next = (1 - row) * m + col;
    else if (event.key === "Home") next = row * m;
    else if (event.key === "End") next = row * m + m - 1;
    else if (event.key === "Enter" || event.key === " ") {
      const key = t.slots[v];
      if (key) {
        const [a, b] = ends(t, key);
        next = v === a ? b : a;
      } else next = v;
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      const key = t.slots[v];
      if (!key) return;
      stopAnim();
      const waiting = t.unplaced.length;
      t = remove(t, key);
      const placedNow = waiting - t.unplaced.length;
      status.textContent = `Deleted ${key}.${waiting ? ` Retried the keys not placed: ${placedNow > 0 ? `${placedNow} placed` : "none placed"}${t.unplaced.length ? `, ${t.unplaced.length} still waiting` : ""}.` : ""}`;
      view = plainView(t, v);
      focusSlot = true;
      frame.schedule();
      return;
    } else return;
    event.preventDefault();
    focusSlot = true;
    select(next);
  };
  const onFocusIn = (event: FocusEvent) => {
    const r = (event.target as Element).closest?.(".cuckoo-graph-slot");
    if (r && Number(r.getAttribute("data-v")) !== view.cursor) {
      focusSlot = true;
      select(Number(r.getAttribute("data-v")));
    } else if (r) focusSlot = true;
  };
  let blurTimer = 0;
  const onFocusOut = () => {
    clearTimeout(blurTimer);
    blurTimer = window.setTimeout(() => {
      if (!plot.contains(document.activeElement)) focusSlot = false;
    }, 50);
  };

  form.addEventListener("submit", onSubmit);
  form.addEventListener("click", onButton);
  plot.addEventListener("click", onClick);
  plot.addEventListener("keydown", onKey);
  plot.addEventListener("focusin", onFocusIn);
  plot.addEventListener("focusout", onFocusOut);
  for (const c of form.querySelectorAll<HTMLInputElement | HTMLButtonElement>("input, button")) c.disabled = false;
  draw();

  return () => {
    form.removeEventListener("submit", onSubmit);
    form.removeEventListener("click", onButton);
    plot.removeEventListener("click", onClick);
    plot.removeEventListener("keydown", onKey);
    plot.removeEventListener("focusin", onFocusIn);
    plot.removeEventListener("focusout", onFocusOut);
    stopAnim();
    clearTimeout(blurTimer);
    frame.cancel();
  };
}
