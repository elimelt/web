// Browser side: the key, the query or both are dragged along the line, or
// moved with the arrow keys, and the hands turn with them.

import { define, eachFrame, part } from "#lib/figure.ts";
import { LAST, OPENING, moveBoth, moveKey, moveQuery, type State } from "./model.ts";
import { at, dials, readout } from "./render.ts";

define("rope-hands", (root) => {
  const track = part(root, "track");
  let s: State = OPENING;
  let held: { what: string; from: number; start: State } | null = null;
  let run = 0;

  const draw = eachFrame(() => {
    track.style.setProperty("--k", at(s.key));
    track.style.setProperty("--q", at(s.query));
    part(root, "key").textContent = `${s.key}`;
    part(root, "query").textContent = `${s.query}`;
    for (const el of track.querySelectorAll<HTMLElement>("[data-move]")) el.setAttribute("aria-valuenow", `${el.dataset.move === "query" ? s.query : s.key}`);
    part(root, "dials").innerHTML = dials(s);
    part(root, "read").innerHTML = readout(s);
  });
  const move = (what: string, start: State, by: number) => {
    s = what === "key" ? moveKey(start, start.key + by) : what === "query" ? moveQuery(start, start.query + by) : moveBoth(start, by);
    draw();
  };
  const where = (event: PointerEvent) => {
    const r = track.getBoundingClientRect();
    return ((event.clientX - r.left) / r.width) * LAST;
  };

  track.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    const handle = (event.target as Element).closest<HTMLElement>("[data-move]");
    const x = where(event);
    // Close together, the key's handle lies under the query's: below the line is the key.
    held = handle ? { what: handle.dataset.move!, from: x, start: s } : null;
    if (!held) return;
    run++;
    track.setPointerCapture(event.pointerId);
    handle!.focus();
    event.preventDefault();
  });
  track.addEventListener("pointermove", (event) => {
    if (held) move(held.what, held.start, where(event) - held.from);
  });
  for (const type of ["pointerup", "pointercancel"]) track.addEventListener(type, () => (held = null));
  track.addEventListener("keydown", (event) => {
    const what = (event.target as HTMLElement).dataset.move;
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 20, PageDown: -20, Home: -LAST, End: LAST }[event.key];
    if (!what || !by) return;
    event.preventDefault();
    run++;
    move(what, s, by);
  });

  /** "key=300, query=340": gets there in under a second, or at once if motion is unwanted. */
  const apply = (state: string) => {
    const to = Object.fromEntries(state.split(",").map((p) => p.trim().split("=")).map(([k, v]) => [k, Number(v)])) as unknown as State;
    const from = s;
    const me = ++run;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      s = to;
      return draw();
    }
    const begin = performance.now();
    const step = (now: number) => {
      if (me !== run) return;
      const t = Math.min(1, Math.max(0, now - begin) / 900);
      const e = t * t * (3 - 2 * t);
      // Both ends round the same way, so a move of both keeps its distance.
      const key = Math.round(from.key + (to.key - from.key) * e);
      const apart = Math.round(from.query - from.key + (to.query - to.key - from.query + from.key) * e);
      s = { key, query: key + apart };
      draw();
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  return { apply };
});
