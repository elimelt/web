import { define, eachFrame, enable, part } from '#lib/figure.ts';
import { parse, place, SPAN, START, type State } from './model.ts';
import { plot, rate, says, spoken, x, y } from './render.ts';

define('platter-reach', (root) => {
  let state: State = START;
  const [plane, arm, picture, table, line] = ['plane', 'arm', 'plot', 'says', 'rate'].map((n) => part(root, n));
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[type=radio]')];
  // Radio groups are page-wide, so two copies of the figure need two names.
  for (const r of radios) r.name = `depth-${root.id || 'platter'}`;
  enable(root);

  const draw = eachFrame(() => {
    picture.innerHTML = plot(state);
    table.innerHTML = says(state);
    line.textContent = rate(state.depth);
    arm.style.left = x(state.arm.t);
    arm.style.top = y(state.arm.track);
    arm.setAttribute('aria-valuenow', String(Math.round(state.arm.track * 100)));
    arm.setAttribute('aria-valuetext', spoken(state));
    for (const r of radios) r.checked = Number(r.value) === state.depth;
  });
  const move = (t: number, track: number) => {
    state = { ...state, arm: place(t, track) };
    draw();
  };
  const to = (e: MouseEvent) => {
    const b = plane.getBoundingClientRect();
    move(((e.clientX - b.left) / b.width) * SPAN, ((e.clientY - b.top) / b.height - 0.03) / 0.94);
  };

  arm.addEventListener('pointerdown', (e) => {
    arm.setPointerCapture(e.pointerId);
    e.preventDefault();
    arm.focus({ preventScroll: true });
  });
  arm.addEventListener('pointermove', (e) => arm.hasPointerCapture(e.pointerId) && to(e));
  plane.addEventListener('click', (e) => !arm.contains(e.target as Node) && to(e));
  arm.addEventListener('keydown', (e) => {
    const [dt, dy] = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }[e.key] ?? [0, 0];
    if (!dt && !dy) return;
    e.preventDefault();
    const by = e.shiftKey ? 5 : 1;
    move(state.arm.t + dt * by, state.arm.track + dy * by);
  });
  for (const r of radios)
    r.addEventListener('change', () => {
      state = { ...state, depth: Number(r.value) };
      draw();
    });

  return {
    apply(words) {
      state = parse(words);
      draw();
    },
    target: () => plane,
  };
});
