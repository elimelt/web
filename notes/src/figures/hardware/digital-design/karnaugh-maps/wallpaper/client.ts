// Browser side of the wallpaper map: loops drawn by a drag, a finger or the
// arrow keys. A finger that lands on a 0 scrolls the page, since no loop can
// start there.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { MAPS, add, bits, cellAt, parseCells, parseLoops, toBlock, zerosIn, type Block, type MapName, type Span } from "../model.ts";
import { under } from "../plane.ts";
import { cellsHtml, draftHtml, labelsHtml, loopsHtml, recolour, refusal, start, state, sumHtml, verdictHtml } from "./render.ts";

define("karnaugh-wallpaper", (root) => {
  const plane = part(root, "plane");
  const clear = part<HTMLButtonElement>(root, "clear");
  let s = start(root.dataset.map as MapName);
  let hover = -1;

  const draw = eachFrame(() => {
    part(root, "draft").innerHTML = draftHtml(s);
    part(root, "labels").innerHTML = labelsHtml(hover >= 0 ? { ...s, active: hover } : s);
    clear.hidden = !s.loops.length;
  });
  const settle = () => {
    hover = -1;
    part(root, "cells").innerHTML = cellsHtml(s);
    part(root, "loops").innerHTML = loopsHtml(s);
    part(root, "sum").innerHTML = sumHtml(s);
    part(root, "verdict").innerHTML = verdictHtml(s);
    draw();
  };

  const remove = (i: number) => {
    s.loops = s.loops.filter((_, k) => k !== i);
    s.active = -1;
    s.draft = null;
    s.said = "";
    settle();
  };

  /** Shows a drag; returns its block when it may become a loop, else why not. */
  const sketch = (span: Span): Block | string => {
    const found = toBlock(span);
    const h = found.h;
    const w = found.w;
    const why = found.r === undefined ? refusal.side() : zerosIn(found, s.fn).length ? refusal.zero(found, s.fn) : "";
    // A drag longer than four cells is a full side: keep the end it started from.
    const from = (a: number, b: number, side: number) => (b < a ? a - side + 1 : a);
    s.draft = { r: from(span.r0, span.r1, h), c: from(span.c0, span.c1, w), h, w, bad: Boolean(why) };
    return why || (found as Block);
  };
  const finish = (span: Span) => {
    const got = sketch(span);
    if (typeof got === "string") s.said = got;
    else {
      const r = add(s.loops.map((l) => l.block), got);
      s.draft = null;
      if (r.inside) s.said = refusal.inside(r.inside);
      else {
        const loops = s.loops.filter((l) => r.loops.includes(l.block));
        let colour = 0;
        while (loops.some((l) => l.colour === colour)) colour++;
        s.loops = [...loops, { block: got, colour }];
        s.active = s.loops.length - 1;
        s.said = r.gone.length ? refusal.took(r.gone.length, got) : "";
      }
    }
    settle();
  };

  // Pointer: press on one corner of the loop, let go on the other.
  let drag: null | { pointer: number; span: Span } = null;
  const at = (e: PointerEvent) => under(e.clientX, e.clientY, plane.getBoundingClientRect());
  plane.addEventListener("pointerdown", (e) => {
    if (e.button || drag) return;
    const { r, c } = at(e);
    const m = cellAt(r, c);
    if (e.pointerType === "touch" && !s.fn.on.includes(m) && !s.fn.dc.includes(m)) return;
    drag = { pointer: e.pointerId, span: { r0: r, c0: c, r1: r, c1: c } };
    plane.setPointerCapture(e.pointerId);
    cursor = null;
    s.said = "";
    sketch(drag.span);
    draw();
  });
  plane.addEventListener("pointermove", (e) => {
    if (drag?.pointer !== e.pointerId) return;
    const { r, c } = at(e);
    if (r === drag.span.r1 && c === drag.span.c1) return;
    drag.span = { ...drag.span, r1: r, c1: c };
    sketch(drag.span);
    draw();
  });
  plane.addEventListener("pointerup", (e) => {
    if (drag?.pointer !== e.pointerId) return;
    const { span } = drag;
    drag = null;
    finish(span);
  });
  plane.addEventListener("pointercancel", (e) => {
    if (drag?.pointer !== e.pointerId) return;
    drag = null;
    s.draft = null;
    draw();
  });

  // Keys: a cursor that Shift stretches from its anchor.
  let cursor: Span | null = null;
  const ARROWS: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
  const kind = (m: number) => (s.fn.on.includes(m) ? "1" : s.fn.dc.includes(m) ? "X" : "0");
  const point = () => {
    if (!cursor) return;
    const got = sketch(cursor);
    const m = cellAt(cursor.r1, cursor.c1);
    const one = cursor.r0 === cursor.r1 && cursor.c0 === cursor.c1;
    part(root, "say").textContent = one ? `${bits(m)}: ${kind(m)}` : typeof got === "string" ? got : `${got.h} by ${got.w}`;
    draw();
  };
  plane.addEventListener("keydown", (e) => {
    const step = ARROWS[e.key];
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (step) {
      const next = (v: number, d: number) => Math.min(4, Math.max(-1, v + d));
      cursor ??= { r0: 0, c0: 0, r1: 0, c1: 0 };
      const r1 = next(cursor.r1, step[0]);
      const c1 = next(cursor.c1, step[1]);
      cursor = e.shiftKey ? { ...cursor, r1, c1 } : { r0: r1, c0: c1, r1, c1 };
      s.said = "";
      point();
    } else if ((e.key === "Enter" || e.key === " ") && cursor) {
      const span = cursor;
      finish(span);
      cursor = { r0: span.r1, c0: span.c1, r1: span.r1, c1: span.c1 };
      if (!s.draft) point();
    } else if (e.key === "Backspace" || e.key === "Delete") {
      if (s.loops.length) remove(s.loops.length - 1);
    } else if (e.key === "Escape" && cursor) {
      cursor = { r0: cursor.r1, c0: cursor.c1, r1: cursor.r1, c1: cursor.c1 };
      point();
    } else return;
    e.preventDefault();
  });
  plane.addEventListener("focus", () => {
    if (!plane.matches(":focus-visible") || drag) return;
    cursor ??= { r0: 0, c0: 0, r1: 0, c1: 0 };
    point();
  });
  plane.addEventListener("blur", () => {
    if (!cursor) return;
    cursor = null;
    s.draft = null;
    draw();
  });

  // The sum: point at a product to see its digits, press it to take it away.
  const sum = part(root, "sum");
  const term = (e: Event) => (e.target as Element).closest<HTMLButtonElement>('button[name="term"]');
  sum.addEventListener("click", (e) => {
    const b = term(e);
    if (!b) return;
    const i = Number(b.value);
    remove(i);
    (sum.querySelectorAll("button")[Math.min(i, s.loops.length - 1)] ?? plane).focus({ preventScroll: true });
  });
  for (const type of ["pointerover", "focusin"] as const) {
    sum.addEventListener(type, (e) => {
      const b = term(e);
      if (b && hover !== Number(b.value)) {
        hover = Number(b.value);
        draw();
      }
    });
  }
  for (const type of ["pointerleave", "focusout"] as const) {
    sum.addEventListener(type, () => {
      if (hover >= 0) {
        hover = -1;
        draw();
      }
    });
  }
  clear.addEventListener("click", () => {
    s = { ...s, loops: [], active: -1, draft: null, said: "" };
    settle();
    plane.focus({ preventScroll: true });
  });

  // The reader's own map.
  const fields = [...root.querySelectorAll<HTMLInputElement>(".km-own input")];
  const read = (loops = "") => {
    const [on, dc] = fields.map((f) => parseCells(f.value));
    if (!on || !dc) {
      part(root, "verdict").textContent = "Cells are numbers from 0 to 15, such as 0, 2, 8-11.";
      return;
    }
    s = { ...state({ on, dc: dc.filter((m) => !on.includes(m)) }, parseLoops(loops)), name: !dc.length && String(on) === String(MAPS.zeros.on) ? "not F" : "Y" };
    settle();
  };
  for (const f of fields) f.addEventListener("input", () => read());

  enable(root);
  return {
    /** "BD, A'C'D" draws those loops; "cells 1-6;8-15;BD" also fills in the fields. */
    apply: (what) => {
      if (what.startsWith("cells ")) {
        const [on, dc = "", loops = ""] = what.slice(6).split(";");
        fields[0].value = on;
        fields[1].value = dc;
        read(loops);
        return;
      }
      const loops = recolour(s.loops, parseLoops(what));
      s = { ...s, loops, active: loops.length - 1, draft: null, said: "" };
      settle();
    },
  };
});

