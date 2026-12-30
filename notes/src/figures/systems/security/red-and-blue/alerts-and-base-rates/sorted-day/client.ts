import { define, enable, part } from "#lib/figure.ts";
import { LINES, START, count, parse } from "./model.ts";
import { lineWords, rowsHtml, sumHtml, whyHtml } from "./render.ts";

define("rb-alerts", (root) => {
  let s = { ...START };
  const line = part<HTMLInputElement>(root, "line");
  const decoy = part<HTMLInputElement>(root, "decoy");
  const rare = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const draw = () => {
    const d = count(s);
    line.value = String(LINES.indexOf(s.line));
    line.setAttribute("aria-valuetext", lineWords(s.line));
    decoy.checked = s.decoy;
    for (const r of rare) r.checked = Number(r.value) === s.intruders;
    part(root, "words").textContent = lineWords(s.line);
    part(root, "sum").innerHTML = sumHtml(s, d);
    part(root, "rows").innerHTML = rowsHtml(s, d);
    part(root, "why").textContent = whyHtml(d);
  };
  line.addEventListener("input", () => {
    s.line = LINES[Number(line.value)];
    draw();
  });
  decoy.addEventListener("change", () => {
    s.decoy = decoy.checked;
    draw();
  });
  for (const r of rare)
    r.addEventListener("change", () => {
      s.intruders = Number(r.value);
      draw();
    });
  enable(root);
  return {
    apply: (text) => {
      const next = parse(text);
      if (!next) return;
      s = next;
      draw();
    },
  };
});
