// Browser side: the top of each column and the price line can be dragged, or
// moved with the arrow keys.

import { define, eachFrame, part } from "#lib/figure.ts";
import { NOISE, START, UNIT, missed, parse, setPower, setPrice, unspent, type State } from "./model.ts";
import { TALL, channelText, priceText, scale, up, verdict } from "./render.ts";

define("priced-power", (root) => {
  let state: State = START;
  const stage = root.querySelector<HTMLElement>(".pp-stage")!;
  const columns = [...root.querySelectorAll<HTMLElement>(".pp-col[data-i]")];
  const grips = [...root.querySelectorAll<HTMLElement>(".pp-grip")];
  const tag = part(root, "price");
  const cells = (name: string) => [...root.querySelectorAll<HTMLElement>(`[data-cell="${name}"]`)];
  const powerCells = cells("power");
  const missedCells = cells("missed");

  const draw = eachFrame(() => {
    const spare = unspent(state.power);
    columns.forEach((col, i) => {
      const x = state.power[i] / UNIT;
      col.querySelector<HTMLElement>(".pp-power")!.style.height = up(x);
      grips[i].style.bottom = up(NOISE[i] + x);
      grips[i].setAttribute("aria-valuenow", String(x));
      grips[i].setAttribute("aria-valuetext", channelText(state, i));
    });
    part(root, "spare").style.height = up(spare / UNIT);
    [...state.power, spare].forEach((n, i) => (powerCells[i].textContent = (n / UNIT).toFixed(2)));
    missed(state).forEach((m, i) => (missedCells[i].textContent = m.toFixed(3)));
    part(root, "line").style.bottom = up(1 / state.price);
    tag.querySelector("b")!.textContent = state.price.toFixed(2);
    tag.setAttribute("aria-valuenow", (1 / state.price).toFixed(3));
    tag.setAttribute("aria-valuetext", priceText(state.price));
    part(root, "scale").innerHTML = scale(state);
    part(root, "verdict").innerHTML = verdict(state);
  });
  const set = (next: State) => {
    state = next;
    draw();
  };

  /** Follows the pointer from where it took hold; move() gets the change in height, in units of power. */
  const drag = (el: HTMLElement, hold: () => (change: number) => void) => {
    let move: ((change: number) => void) | null = null;
    let from = 0;
    el.addEventListener("pointerdown", (event) => {
      if (event.button) return;
      event.preventDefault();
      el.setPointerCapture(event.pointerId);
      el.focus();
      from = event.clientY;
      move = hold();
    });
    el.addEventListener("pointermove", (event) => move?.(((from - event.clientY) / columns[0].getBoundingClientRect().height) * TALL));
    for (const end of ["pointerup", "pointercancel"] as const) el.addEventListener(end, () => (move = null));
  };
  const STEPS: Record<string, number> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10, Home: -1000, End: 1000 };
  const keys = (el: HTMLElement, step: (hundredths: number) => void) =>
    el.addEventListener("keydown", (event) => {
      if (!(event.key in STEPS)) return;
      event.preventDefault();
      step(STEPS[event.key]);
    });

  grips.forEach((grip, i) => {
    grip.tabIndex = 0;
    drag(grip, () => {
      const { power } = state;
      return (change) => set({ ...state, power: setPower(power, i, power[i] + change * UNIT) });
    });
    keys(grip, (step) => set({ ...state, power: setPower(state.power, i, state.power[i] + step) }));
  });
  tag.tabIndex = 0;
  drag(tag, () => {
    const height = 1 / state.price;
    return (change) => set({ ...state, price: setPrice(1 / Math.max(0.01, height + change)) });
  });
  // Up raises the line, which lowers the price.
  keys(tag, (step) => set({ ...state, price: setPrice(state.price - step / 100) }));
  stage.classList.add("pp-live");
  return { apply: (text) => set(parse(text, state)) };
});
