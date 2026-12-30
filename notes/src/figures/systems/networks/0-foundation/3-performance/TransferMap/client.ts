// Browser side: the transfer is typed, dragged over the map (up and down for
// its size, sideways for the link's rate) or moved with the arrow keys.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { LIMITS, RATE, SIZE, START, TIME, read, share, state, write, type Transfer, type Unit } from "./model.ts";
import { VIEW, dotsSvg, movesSvg, placeAt, saysHtml, shadesSvg, speak, spot, stripsHtml } from "./render.ts";

const two = (x: number): number => Number(x.toPrecision(2));

define("transfer-map", (root) => {
  let now: Transfer = { ...START };
  const map = part(root, "map");
  const here = part(root, "here");
  const kind = part<HTMLSelectElement>(root, "kind");
  const fields = {
    size: { input: part<HTMLInputElement>(root, "size"), units: SIZE },
    rate: { input: part<HTMLInputElement>(root, "rate"), units: RATE },
    rtt: { input: part<HTMLInputElement>(root, "rtt"), units: TIME },
  } satisfies Record<string, { input: HTMLInputElement; units: Unit[] }>;
  const names = Object.keys(fields) as (keyof typeof fields)[];
  let drawn = now.fresh;

  const draw = eachFrame(() => {
    if (drawn !== now.fresh) {
      drawn = now.fresh;
      part(root, "shades").innerHTML = shadesSvg(now.fresh);
      part(root, "dots").innerHTML = dotsSvg(now.fresh);
    }
    part(root, "moves").innerHTML = movesSvg(now);
    part(root, "strips").innerHTML = stripsHtml(now);
    part(root, "says").innerHTML = saysHtml(now);
    const p = spot(now);
    here.style.left = `${(p.x / VIEW.width) * 100}%`;
    here.style.top = `${(p.y / VIEW.height) * 100}%`;
    here.setAttribute("aria-valuenow", String(Math.round(100 * share(now))));
    here.setAttribute("aria-valuetext", speak(now));
  });
  /** Shows a new transfer everywhere but in the field being typed in. */
  const set = (next: Transfer, typing?: HTMLInputElement) => {
    now = next;
    kind.value = now.fresh ? "new" : "open";
    for (const name of names) {
      const { input, units } = fields[name];
      if (input === typing) continue;
      input.value = write(now[name], units);
      input.removeAttribute("aria-invalid");
    }
    draw();
  };

  for (const name of names) {
    const { input, units } = fields[name];
    input.addEventListener("input", () => {
      const x = read(input.value, units, now[name], LIMITS[name]);
      input.toggleAttribute("aria-invalid", x === null);
      if (x !== null) set({ ...now, [name]: x }, input);
    });
    input.addEventListener("change", () => set(now));
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") input.blur();
    });
  }
  kind.addEventListener("change", () => set({ ...now, fresh: kind.value === "new" }));

  const moveTo = (event: MouseEvent) => {
    const box = map.getBoundingClientRect();
    const at = placeAt(((event.clientX - box.left) / box.width) * VIEW.width, ((event.clientY - box.top) / box.height) * VIEW.height);
    set({ ...now, size: two(at.size), rate: two((at.product * 8) / now.rtt) });
  };
  // A finger drags the ring only, so the page still scrolls from the rest of the map.
  let held = false;
  map.addEventListener("pointerdown", (event) => {
    if (event.button || (event.pointerType === "touch" && event.target !== here)) return;
    event.preventDefault();
    held = true;
    map.setPointerCapture(event.pointerId);
    here.focus({ preventScroll: true });
    if (event.target !== here) moveTo(event);
  });
  map.addEventListener("pointermove", (event) => {
    if (held) moveTo(event);
  });
  for (const type of ["pointerup", "pointercancel"]) map.addEventListener(type, () => (held = false));
  map.addEventListener("click", (event) => {
    if ((event as PointerEvent).pointerType === "touch" && event.target !== here) moveTo(event);
  });
  here.addEventListener("keydown", (event) => {
    const step = { ArrowUp: ["size", 1], ArrowDown: ["size", -1], ArrowRight: ["rate", 1], ArrowLeft: ["rate", -1] }[event.key] as ["size" | "rate", number] | undefined;
    if (!step) return;
    event.preventDefault();
    const [name, way] = step;
    const [min, max] = LIMITS[name];
    set({ ...now, [name]: Math.min(max, Math.max(min, two(now[name] * 10 ** (way / (event.shiftKey ? 1 : 5))))) });
  });

  enable(root);
  kind.disabled = false;
  here.tabIndex = 0;
  return { apply: (s) => set(state(s)), target: () => map };
});
