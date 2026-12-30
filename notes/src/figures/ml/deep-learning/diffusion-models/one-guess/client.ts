// Browser side: the noisy point is dragged or moved with the arrow keys, the
// slider sets the noise, and the button takes one step of the sampler.
import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { HIGH, LIM, LOW, START, candidatesText, finished, half, inner, place, sigmaText, toSlider, type State } from "./render.ts";

define("diffusion-guess", (root) => {
  const plane = root.querySelector<SVGSVGElement>("svg")!;
  const slider = part<HTMLInputElement>(root, "noise");
  const next = part<HTMLButtonElement>(root, "step");
  const again = part<HTMLButtonElement>(root, "again");
  let state: State = START;
  let held = false;

  const draw = eachFrame(() => {
    plane.innerHTML = inner(state);
    plane.setAttribute("aria-label", `Move the noisy point with the arrow keys. ${place(state)}`);
    slider.value = String(toSlider(state.sigma));
    slider.setAttribute("aria-valuetext", sigmaText(state.sigma));
    part<HTMLOutputElement>(root, "sigma").value = sigmaText(state.sigma);
    part(root, "count").textContent = candidatesText(state);
    next.disabled = finished(state);
    again.hidden = !state.trail.length;
  });
  const set = (change: Partial<State>) => {
    state = { ...state, ...change };
    draw();
  };
  const clamp = (v: number) => Math.max(-LIM + 0.1, Math.min(LIM - 0.1, v));
  const move = (x: number, y: number) => set({ x: clamp(x), y: clamp(y), trail: [] });
  const toPlane = (event: PointerEvent) => {
    const r = plane.getBoundingClientRect();
    move(((event.clientX - r.left) / r.width - 0.5) * 2 * LIM, (0.5 - (event.clientY - r.top) / r.height) * 2 * LIM);
  };

  enable(root);
  plane.tabIndex = 0;
  draw();
  plane.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    held = true;
    plane.setPointerCapture(event.pointerId);
    toPlane(event);
  });
  plane.addEventListener("pointermove", (event) => held && toPlane(event));
  for (const type of ["pointerup", "pointercancel"]) plane.addEventListener(type, () => (held = false));
  plane.addEventListener("keydown", (event) => {
    const by = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[event.key];
    if (!by) return;
    event.preventDefault();
    move(state.x + by[0], state.y + by[1]);
  });
  slider.addEventListener("input", () => set({ sigma: Math.min(HIGH, Math.max(LOW, 2 ** Number(slider.value))), trail: [] }));
  next.addEventListener("click", () => set(half(state)));
  again.addEventListener("click", () => {
    set(START);
    next.focus();
  });
  return {
    /** A noise level with the opening point, or "steps 3": that many steps from the opening. */
    apply(what) {
      const [word, count] = what.split(" ");
      state = START;
      if (word === "steps") for (let i = 0; i < Number(count); i++) state = half(state);
      else state = { ...START, sigma: Number(word) };
      draw();
    },
  };
});
