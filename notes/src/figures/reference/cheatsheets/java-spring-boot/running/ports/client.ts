import { define, enable } from '#lib/figure.ts';
import { PLACES, status } from './model.ts';
import { line } from './render.ts';

define('boot-ports', (root) => {
  const boxes = [...root.querySelectorAll<HTMLInputElement>('input')];
  const out = root.querySelector('output')!;
  const read = () => boxes.reduce((set, b) => set | (b.checked ? Number(b.value) : 0), 0);
  const draw = () => {
    const set = read();
    for (const p of PLACES) {
      const el = root.querySelector<HTMLElement>(`[data-bit="${p.bit}"]`)!;
      const s = status(set, p);
      el.dataset.status = s;
      el.querySelector('.status')!.textContent = s === 'off' ? '' : s;
    }
    out.innerHTML = line(set);
  };
  enable(root);
  root.addEventListener('change', draw);
  draw();
  return {
    apply(state) {
      for (const b of boxes) b.checked = (Number(state) & Number(b.value)) !== 0;
      draw();
    },
  };
});
