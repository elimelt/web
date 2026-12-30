// Browser side: the slider and the switch move the dots; a dot or a count
// picks the sentence whose text is shown.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { byLine, FIRST, type Kind, type Rule, type Texts, WIDTHS, bleu, followed, logp, members, shown, stack } from "./model.ts";
import { countText, followedHtml, minus, place } from "./render.ts";

const TEXTS = "/ml/nlp/decoding-strategies-experiments/dots-texts.json";

define("decoding-dots", (root) => {
  const slider = part<HTMLInputElement>(root, "k");
  const svg = root.querySelector<SVGSVGElement>(".dd-field svg")!;
  const dots = [...svg.querySelectorAll<SVGCircleElement>("circle")];
  let at = FIRST;
  let texts: Promise<Texts[]> | null = null;

  const rule = () => root.querySelector<HTMLInputElement>('[name="dd-rule"]:checked')!.value as Rule;
  const draw = eachFrame(() => {
    const k = Number(slider.value);
    const r = rule();
    const places = stack(r, k);
    for (const c of dots) {
      const i = Number(c.dataset.i);
      c.setAttribute("transform", place(places[i]));
      if (places[i].kind) c.dataset.kind = places[i].kind;
      else delete c.dataset.kind;
      c.classList.toggle("dd-on", i === at);
    }
    slider.setAttribute("aria-valuetext", String(WIDTHS[k]));
    part<HTMLOutputElement>(root, "width").value = String(WIDTHS[k]);
    part<HTMLOutputElement>(root, "logp").value = minus(logp(r)[k], 1);
    part<HTMLOutputElement>(root, "bleu").value = minus(bleu(r)[k], 1);
    root.dataset.rule = r;
    for (const i of root.querySelectorAll<HTMLElement>(".dd-plot i")) i.classList.toggle("dd-now", i.dataset.rule === r && Number(i.dataset.k) === k);
    for (const kind of ["short", "english"] as const) {
      const b = part<HTMLButtonElement>(root, kind);
      const n = members(kind, r, k).length;
      b.innerHTML = countText(kind, n);
      b.disabled = !n;
    }
    const tell = (t: Texts) => (part(root, "follow").innerHTML = followedHtml(shown(t, r, k)));
    if (at === FIRST) tell(followed);
    else {
      texts ??= fetch(TEXTS).then((x) => x.json());
      const wanted = at;
      texts.then(
        (all) => wanted === at && tell(all[at]),
        () => {
          texts = null;
          part(root, "follow").textContent = "The texts did not load.";
        },
      );
    }
  });
  const pick = (i: number) => {
    at = i;
    const c = dots.find((d) => Number(d.dataset.i) === i)!;
    svg.append(c);
    draw();
  };
  const next = (kind: Kind) => {
    const list = members(kind, rule(), Number(slider.value));
    if (list.length) pick(list[(list.indexOf(at) + 1) % list.length]);
  };

  svg.addEventListener("click", (event) => {
    // The nearest dot, so that a fingertip will do.
    const m = svg.getScreenCTM();
    if (!m) return;
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(m.inverse());
    let best = 0;
    let close = Infinity;
    stack(rule(), Number(slider.value)).forEach((d, i) => {
      const [x, y] = place(d).match(/[\d.]+/g)!.map(Number);
      const far = Math.hypot(x - p.x, y - p.y);
      if (far < close) [best, close] = [i, far];
    });
    if (close < 24) pick(best);
  });
  for (const kind of ["short", "english"] as const) part(root, kind).addEventListener("click", () => next(kind));
  root.addEventListener("input", draw);
  enable(root);
  draw();
  return {
    /** "raw 100", or "norm 100 818" to follow that line of the test set. */
    apply(state) {
      const [r, width, who] = state.split(" ");
      root.querySelector<HTMLInputElement>(`[name="dd-rule"][value="${r}"]`)!.checked = true;
      slider.value = String(WIDTHS.indexOf(Number(width)));
      pick(who ? byLine(Number(who)) : FIRST);
    },
  };
});
