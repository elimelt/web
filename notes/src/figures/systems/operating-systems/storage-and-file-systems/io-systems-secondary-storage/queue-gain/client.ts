import { define, enable, part } from '#lib/figure.ts';
import { DEPTHS } from './model.ts';
import { moving, table } from './render.ts';

define('queue-gain', (root) => {
  const range = part<HTMLInputElement>(root, 'depth');
  const [points, rows, out] = ['moving', 'table', 'out'].map((n) => part(root, n));
  enable(root);
  const draw = () => {
    const i = Number(range.value);
    points.innerHTML = moving(i);
    rows.innerHTML = table(i);
    out.textContent = String(DEPTHS[i]);
    range.setAttribute('aria-valuetext', String(DEPTHS[i]));
  };
  range.addEventListener('input', draw);
  return {
    apply(depth) {
      const i = DEPTHS.indexOf(Number(depth));
      if (i < 0) return;
      range.value = String(i);
      draw();
    },
  };
});
