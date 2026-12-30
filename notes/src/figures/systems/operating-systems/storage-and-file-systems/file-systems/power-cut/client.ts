// Browser side: the reader edits the program, drags the cut, and drops
// writes that no flush has covered.
import { define, eachFrame, part } from "#lib/figure.ts";
import { HAS, cut, parse, place, tape, type How, type Program, type Row, type Switch } from "./model.ts";
import { OPENS, foundHtml, mark, rowsHtml } from "./render.ts";

define("power-cut", (root) => {
  const list = part(root, "rows");
  const handle = part(root, "cut");
  const found = part(root, "found");
  const box = handle.parentElement!;
  let program: Program = parse(OPENS).program;
  let rows: Row[] = [];
  let lost = new Set<number>();
  let k = 0;

  const input = (name: string) => root.querySelector<HTMLInputElement>(`input[name="${name}"]`);

  function draw() {
    const c = cut(rows, k, lost);
    box.style.setProperty("--k", String(k));
    [...list.children].forEach((li, i) => {
      const m = mark(i, k, c, lost);
      for (const s of ["never", "waiting", "lost"] as const) li.classList.toggle(s, m[s]);
      const tick = rows[i].kind === "write" ? li.querySelector("input") : null;
      if (!tick) return;
      tick.disabled = !m.waiting;
      tick.checked = m.landed;
      li.querySelector(".fate")!.textContent = m.fate;
    });
    handle.setAttribute("aria-valuemax", String(rows.length));
    handle.setAttribute("aria-valuenow", String(k));
    found.innerHTML = foundHtml(c);
    handle.setAttribute("aria-valuetext", found.querySelector(".when")!.textContent!);
  }

  function load(next: Program, at: string | number, without: number[] = []) {
    program = next;
    rows = tape(program);
    list.innerHTML = rowsHtml(rows, program);
    box.style.setProperty("--n", String(rows.length));
    k = typeof at === "number" ? at : place(rows, at);
    const waiting = cut(rows, k, new Set()).waiting;
    lost = new Set(without.map((n) => waiting[n - 1]));
    for (const el of root.querySelectorAll<HTMLInputElement>('.program input, li input:not([name^="w"])')) el.disabled = false;
    input("auto")!.disabled = !HAS[program.how].includes("raw");
    input("auto")!.checked = !program.raw;
    for (const el of root.querySelectorAll<HTMLInputElement>('input[name="how"]')) el.checked = el.value === program.how;
    draw();
  }
  const soon = eachFrame(draw);
  const moveTo = (to: number) => {
    k = Math.max(0, Math.min(rows.length, to));
    soon();
  };

  // A change of program keeps the moment of the cut: just after "saved", or as many seconds later.
  function change(next: Program, focus: string) {
    const c = cut(rows, k, new Set());
    const fresh = tape(next);
    const zero = fresh.findIndex((r) => r.text === 'puts("saved")');
    let to = zero + 1;
    if (c.saved) {
      const t = fresh[zero].t + (c.from! < 1 && c.to !== null ? 0.5 : c.to === null ? c.from! + 1 : (c.from! + c.to) / 2);
      while (to < fresh.length && (fresh[to].kind === "gap" || fresh[to].t <= t)) to++;
    }
    load(next, to);
    input(focus)?.focus();
  }

  root.addEventListener("change", (event) => {
    const el = event.target as HTMLInputElement;
    if (el.name === "how") change({ how: el.value as How, x: false, f: false, d: false, raw: program.raw }, "");
    else if (el.name === "auto") change({ ...program, raw: !el.checked }, "auto");
    else if (/^w\d/.test(el.name)) {
      const i = Number(el.name.slice(1));
      if (el.checked) lost.delete(i);
      else lost.add(i);
      draw();
    } else change({ ...program, [el.name as Switch]: el.checked }, el.name);
  });

  list.addEventListener("click", (event) => {
    if ((event.target as Element).closest("label")) return;
    const li = (event.target as Element).closest<HTMLElement>("li");
    if (li) moveTo(Number(li.dataset.i) + 1);
  });
  handle.addEventListener("keydown", (event) => {
    const by: Record<string, number> = { ArrowDown: k + 1, ArrowRight: k + 1, ArrowUp: k - 1, ArrowLeft: k - 1, Home: 0, End: rows.length, PageDown: k + 5, PageUp: k - 5 };
    if (!(event.key in by)) return;
    event.preventDefault();
    moveTo(by[event.key]);
  });
  handle.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    handle.focus({ preventScroll: true });
    handle.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent) => {
      const r = list.getBoundingClientRect();
      moveTo(Math.round(((e.clientY - r.top) / r.height) * rows.length));
    };
    handle.addEventListener("pointermove", move);
    const stop = () => handle.removeEventListener("pointermove", move);
    handle.addEventListener("pointerup", stop, { once: true });
    handle.addEventListener("pointercancel", stop, { once: true });
  });

  const start = parse(OPENS);
  load(start.program, start.at);
  return {
    apply(state) {
      const s = parse(state);
      load(s.program, s.at, s.lost);
    },
    target: () => root.querySelector(".both"),
  };
});
