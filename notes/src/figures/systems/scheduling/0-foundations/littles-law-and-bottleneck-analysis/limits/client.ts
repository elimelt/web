// Browser side: two demands and the size of the pool; everything is computed again.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { MEASURED, type Settings } from "./model.ts";
import { keyHtml, rSvg, spoken, tellHtml, xSvg } from "./render.ts";

let count = 0;

define("ll-limits", (root) => {
  const cpu = part<HTMLInputElement>(root, "cpu");
  const io = part<HTMLInputElement>(root, "io");
  const pool = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  let s: Settings = MEASURED;

  const draw = eachFrame(() => {
    part<HTMLOutputElement>(root, "cpu-out").value = `${s.cpu.toFixed(2)} ms`;
    part<HTMLOutputElement>(root, "io-out").value = `${s.io.toFixed(2)} ms`;
    const x = part(root, "x");
    x.innerHTML = xSvg(s);
    x.setAttribute("aria-label", spoken(s));
    part(root, "r").innerHTML = rSvg(s);
    part(root, "key").innerHTML = keyHtml(s);
    part(root, "tell").innerHTML = tellHtml(s);
  });

  const own = `-${count++}`;
  for (const el of pool) el.name += own;
  enable(root);
  root.addEventListener("input", (event) => {
    const el = event.target as HTMLInputElement;
    if (el === cpu) s = { ...s, cpu: Number(el.value) };
    else if (el === io) s = { ...s, io: Number(el.value) };
    else s = { ...s, ioWorkers: Number(el.value) };
    draw();
  });

  return {
    /** "4 2.14 5.14": I/O workers, CPU ms, I/O ms. */
    apply(text) {
      const [ioWorkers, c, i] = text.split(" ").map(Number);
      s = { ...MEASURED, ioWorkers, cpu: c, io: i };
      cpu.value = String(c);
      io.value = String(i);
      for (const el of pool) el.checked = Number(el.value) === ioWorkers;
      draw();
    },
  };
});
