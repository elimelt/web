// Browser side: the radios pick a recorded setting, dots slide to the bin
// where their reader's book now ends, and a click asks about one reader.

import { define, enable, part } from "#lib/figure.ts";
import { START, bin, counts, parse } from "./model.ts";
import type { Setting } from "./model.ts";
import { FIRST, readers, said, story, stream } from "./render.ts";

define("rr-where", (root) => {
  let s: Setting = { ...START };
  let who = FIRST;
  const svg = root.querySelector("svg")!;
  const dots = [...root.querySelectorAll<SVGCircleElement>("[data-i]")];
  // drawn in their first bin; --b says how many bins to move from there
  const home = readers.map((r) => bin(r, START));
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];

  const tell = () => {
    part(root, "story").innerHTML = story(who, s);
    dots.forEach((d, i) => d.classList.toggle("rw-on", i === who));
  };
  const show = (next: Setting) => {
    const before = readers.map((r) => bin(r, s));
    s = next;
    const c = counts(readers, s);
    root.querySelector('[data-part="stream"]')!.innerHTML = stream(c);
    dots.forEach((d, i) => {
      const b = bin(readers[i], s);
      d.setAttribute("class", `rw-d${b}${b !== before[i] ? " rw-moved" : ""}`);
      d.style.setProperty("--b", String(b - home[i]));
    });
    part(root, "dots").classList.toggle("rw-changed", readers.some((r, i) => bin(r, s) !== before[i]));
    said(c).forEach((t, b) => (part<HTMLOutputElement>(root, `n${b}`).value = t));
    svg.setAttribute("aria-label", `Of 100 readers' next books, ${c[0]} are lost at retrieval, ${c[1]} at ranking and ${c[2]} are shown`);
    for (const r of radios) r.checked = [s.source, String(s.kept), s.ranker].includes(r.value);
    tell();
  };

  enable(root);
  root.addEventListener("change", () => {
    const on = (n: string) => radios.find((r) => r.name === `rw-${n}` && r.checked)!.value;
    show(parse(`${on("source")} ${on("kept")} ${on("ranker")}`));
  });
  svg.addEventListener("click", (e) => {
    const box = svg.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 300;
    const y = ((e.clientY - box.top) / box.width) * 300;
    let best = 8;
    dots.forEach((d, i) => {
      const gap = Math.hypot(Number(d.getAttribute("cx")) + (bin(readers[i], s) - home[i]) * 100 - x, Number(d.getAttribute("cy")) - y);
      if (gap < best) [best, who] = [gap, i];
    });
    tell();
  });
  part(root, "another").addEventListener("click", () => {
    // the next reader who just moved, if any did
    const moved = dots.map((d, i) => (d.classList.contains("rw-moved") ? i : -1)).filter((i) => i >= 0);
    who = moved.length > 1 ? (moved.find((i) => i > who) ?? moved[0]) : (who + 7) % readers.length;
    tell();
  });
  return { apply: (state) => show(parse(state)) };
});
