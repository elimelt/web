// Browser side: a click or tap on a closed row is the guess, and opens it.

import { define, part } from "#lib/figure.ts";
import { HIGH, LOW, ROWS, label, result, start, time, place, type Change, type Kind } from "./model.ts";
import { foot, key, rows } from "./render.ts";

define("worker-guesses", (root) => {
  const s = start();
  const body = part(root, "rows");
  const said = part<HTMLOutputElement>(root, "said");
  const draw = (): void => {
    body.innerHTML = rows(s);
    part(root, "foot").innerHTML = foot(s);
    part(root, "key").innerHTML = key(s);
  };
  const closed = (event: Event): HTMLElement | null => (event.target as Element).closest<HTMLElement>(".gu-closed .gu-track");
  const changeOf = (track: HTMLElement): Change => track.parentElement!.dataset.change as Change;
  const under = (track: HTMLElement, event: PointerEvent | MouseEvent): number => {
    const box = track.getBoundingClientRect();
    return time((100 * (event.clientX - box.left)) / (box.width || 1));
  };
  const ghost = (track: HTMLElement, ms: number): void => {
    const g = track.querySelector<HTMLElement>(".gu-ghost")!;
    g.hidden = false;
    g.style.left = `${place(ms)}%`;
    g.textContent = `${label(ms)} ms`;
    track.classList.add("gu-aiming");
  };
  const commit = (change: Change, ms: number): void => {
    s.guesses.set(change, ms);
    s.open.add(change);
    const name = ROWS.find(([c]) => c === change)![1];
    said.value = `${name}: ${label(result("rare", change).p99)} ms. You said ${label(ms)}.`;
    draw();
  };

  body.addEventListener("pointermove", (event) => {
    const track = closed(event);
    if (track && event.pointerType === "mouse") ghost(track, under(track, event));
  });
  body.addEventListener("pointerout", (event) => {
    const track = closed(event);
    if (!track || track.contains(event.relatedTarget as Node | null)) return;
    track.querySelector<HTMLElement>(".gu-ghost")!.hidden = true;
    track.classList.remove("gu-aiming");
  });
  body.addEventListener("click", (event) => {
    const track = closed(event);
    if (track) commit(changeOf(track), under(track, event));
  });
  body.addEventListener("keydown", (event) => {
    const track = closed(event);
    if (!track) return;
    const now = Number(track.getAttribute("aria-valuenow"));
    const step = { ArrowRight: 1.1, ArrowUp: 1.1, ArrowLeft: 1 / 1.1, ArrowDown: 1 / 1.1, PageUp: 2, PageDown: 0.5 }[event.key];
    if (step || event.key === "Home" || event.key === "End") {
      const ms = event.key === "Home" ? LOW : event.key === "End" ? HIGH : Math.min(Math.max(now * step!, LOW), HIGH);
      track.setAttribute("aria-valuenow", String(ms));
      track.setAttribute("aria-valuetext", `${label(ms)} ms`);
      ghost(track, ms);
    } else if (event.key === "Enter" || event.key === " ") {
      commit(changeOf(track), now);
      body.querySelector<HTMLElement>(".gu-closed .gu-track")?.focus();
    } else return;
    event.preventDefault();
  });

  const apply = (state: string): void => {
    said.value = "";
    if (state === "rare" || state === "smooth") {
      s.kind = state as Kind;
      for (const [c] of ROWS) s.open.add(c);
    } else {
      s.kind = "rare";
      for (const [c] of ROWS) if (state === "all" || state.split(" ").includes(c)) s.open.add(c);
    }
    draw();
  };
  part(root, "foot").addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-act]");
    if (b) apply(b.dataset.act!);
  });
  draw();
  return { apply };
});
