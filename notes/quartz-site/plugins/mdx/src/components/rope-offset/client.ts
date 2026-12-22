// Browser side of the RoPE offset figure: the query and key markers are
// dragged along the position ruler (or moved with the arrow keys); with the
// lock on, both move by the same amount, which leaves every dial's relative
// angle and the score unchanged. Everything is redrawn from render.ts.

import { frameScheduler, svgPoint } from "../../shared/dom";
import { POSITIONS } from "./model";
import { body, GEOS, initialState, posOf, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.rope");
  if (!figure) return () => {};
  const host = figure.querySelector<HTMLElement>('[data-part="body"]')!;
  const s: State = initialState();
  let drag: { which: "q" | "k"; geo: "wide" | "narrow" } | null = null;

  const draw = () => {
    const active = document.activeElement as Element | null;
    const mk = active?.closest?.("[data-marker]")?.getAttribute("data-marker");
    const geoAttr = active?.closest?.("svg")?.getAttribute("data-geo");
    const btn = active instanceof HTMLButtonElement || active instanceof HTMLInputElement ? active.name : null;
    host.innerHTML = body(s, false);
    if (mk && geoAttr) host.querySelector<SVGGElement>(`svg[data-geo="${geoAttr}"] [data-marker="${mk}"]`)?.focus();
    else if (btn && figure.contains(active)) host.querySelector<HTMLElement>(`[name="${btn}"]`)?.focus();
  };
  const frame = frameScheduler(draw);

  const clamp = (p: number) => Math.max(0, Math.min(POSITIONS - 1, p));
  /** Moves one marker to p; with the lock on, the other follows at the same offset. */
  const moveTo = (which: "q" | "k", p: number) => {
    const cur = which === "q" ? s.m : s.n;
    let d = clamp(p) - cur;
    if (s.locked) {
      d = Math.max(-Math.min(s.m, s.n), Math.min(POSITIONS - 1 - Math.max(s.m, s.n), d));
      s.m += d;
      s.n += d;
    } else if (which === "q") s.m = clamp(p);
    else s.n = clamp(p);
    frame.schedule();
  };

  const posAt = (event: PointerEvent, geo: "wide" | "narrow"): number | null => {
    const svg = host.querySelector<SVGSVGElement>(`svg[data-geo="${GEOS[geo].W}"]`);
    if (!svg) return null;
    const pt = svgPoint(svg, event);
    return pt ? posOf(GEOS[geo], pt.x) : null;
  };

  const onDown = (event: PointerEvent) => {
    const svg = (event.target as Element).closest("svg.rope-ruler");
    if (!svg || event.button !== 0) return;
    const geo = svg.getAttribute("data-geo") === String(GEOS.narrow.W) ? "narrow" : "wide";
    const mk = (event.target as Element).closest("[data-marker]")?.getAttribute("data-marker") as "q" | "k" | undefined;
    const p = posAt(event, geo);
    if (p == null) return;
    // A press on the track takes the nearer marker there.
    const which = mk ?? (Math.abs(p - s.m) <= Math.abs(p - s.n) ? "q" : "k");
    drag = { which, geo };
    host.setPointerCapture(event.pointerId);
    event.preventDefault();
    if (!mk) moveTo(which, p);
  };
  const onMove = (event: PointerEvent) => {
    if (!drag) return;
    const p = posAt(event, drag.geo);
    if (p != null) moveTo(drag.which, p);
  };
  const onUp = (event: PointerEvent) => {
    if (!drag) return;
    drag = null;
    if (host.hasPointerCapture(event.pointerId)) host.releasePointerCapture(event.pointerId);
  };

  const onKey = (event: KeyboardEvent) => {
    const mk = (event.target as Element).closest?.("[data-marker]")?.getAttribute("data-marker") as "q" | "k" | undefined;
    if (!mk) return;
    const cur = mk === "q" ? s.m : s.n;
    const steps: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 16, PageDown: -16 };
    let p: number | null = null;
    if (event.key in steps) p = cur + steps[event.key];
    else if (event.key === "Home") p = 0;
    else if (event.key === "End") p = POSITIONS - 1;
    if (p == null) return;
    event.preventDefault();
    moveTo(mk, p);
  };

  const onClick = (event: MouseEvent) => {
    const button = (event.target as Element).closest("button");
    if (!button || button.disabled) return;
    if (button.name === "lock") s.locked = !s.locked;
    else if (button.name === "draw") s.seed += 1;
    else return;
    frame.schedule();
  };
  const onChange = (event: Event) => {
    const input = event.target as HTMLInputElement;
    if (input.name !== "same") return;
    s.same = input.checked;
    frame.schedule();
  };

  host.addEventListener("pointerdown", onDown);
  host.addEventListener("pointermove", onMove);
  host.addEventListener("pointerup", onUp);
  host.addEventListener("pointercancel", onUp);
  host.addEventListener("keydown", onKey);
  host.addEventListener("click", onClick);
  host.addEventListener("change", onChange);
  draw();
  return () => {
    host.removeEventListener("pointerdown", onDown);
    host.removeEventListener("pointermove", onMove);
    host.removeEventListener("pointerup", onUp);
    host.removeEventListener("pointercancel", onUp);
    host.removeEventListener("keydown", onKey);
    host.removeEventListener("click", onClick);
    host.removeEventListener("change", onChange);
    frame.cancel();
  };
}
