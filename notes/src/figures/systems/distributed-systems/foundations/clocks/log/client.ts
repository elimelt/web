// Browser side of the three log figures.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { isLine, mergedHtml, mergedReadout, offsetWords, pairHtml, pastHtml, pastReadout, verdictHtml } from "./render.ts";

/** Puts new rows in place and keeps the keyboard on the row it was on. */
function replace(box: HTMLElement, html: string): void {
  const held = box.contains(document.activeElement) ? (document.activeElement as HTMLButtonElement).value : null;
  box.innerHTML = html;
  if (held) box.querySelector<HTMLButtonElement>(`button[value="${held}"]`)?.focus();
}

const picked = (event: Event): string | undefined => (event.target as Element).closest<HTMLButtonElement>('button[name="line"]')?.value;

define("clocks-merged", (root) => {
  const input = part<HTMLInputElement>(root, "store");
  const draw = eachFrame(() => {
    const o = Number(input.value);
    part(root, "log").innerHTML = mergedHtml(o);
    part(root, "offset").textContent = offsetWords(o);
    part(root, "say").textContent = mergedReadout(o);
    input.setAttribute("aria-valuetext", offsetWords(o));
  });
  input.addEventListener("input", draw);
  enable(root);
  draw();
  return {
    apply(state) {
      input.value = state;
      draw();
    },
  };
});

define("clocks-past", (root) => {
  const show = (id: string) => {
    if (!isLine(id)) return;
    replace(part(root, "log"), pastHtml(id, true));
    part(root, "say").textContent = pastReadout(id);
  };
  root.addEventListener("click", (event) => {
    const id = picked(event);
    if (id) show(id);
  });
  show("c3");
  return { apply: show };
});

define("clocks-verdicts", (root) => {
  let [a, b] = ["a3", "c3"];
  const draw = () => {
    replace(part(root, "log"), pairHtml(a, b, true));
    part(root, "table").innerHTML = verdictHtml(a, b);
  };
  root.addEventListener("click", (event) => {
    const id = picked(event);
    // A new line pushes out the one picked longest ago.
    if (!id || id === a || id === b) return;
    [a, b] = [b, id];
    draw();
  });
  draw();
  return {
    apply(state) {
      const [x, y] = state.split(" ");
      if (!isLine(x) || !isLine(y) || x === y) return;
      [a, b] = [x, y];
      draw();
    },
  };
});
