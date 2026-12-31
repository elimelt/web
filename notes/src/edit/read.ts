// Reads a block of the page into the pieces align.ts works on.
import type { Piece } from "./align.ts";

/** Parts of a block that are the page's own and not its text. */
const OWN = ".anchor, .side-mark, .ed, script, style, wbr";

export const tex = (el: Element): string => el.querySelector('annotation[encoding="application/x-tex"]')?.textContent ?? "";

/** The nearest element that has marks of its own in the source: the wrapper that keeps a formula on one line has none. */
const written = (el: Element, host: Element): Element => {
  while (el !== host && el.matches("span.whole, span:not([class]), font")) el = el.parentElement!;
  return el;
};

export function read(host: Element, atoms?: ReadonlySet<Element>): Piece<Element>[] {
  const out: Piece<Element>[] = [];
  const walk = (parent: Node, into: Piece<Element>[]) => {
    for (const node of parent.childNodes) {
      if (node.nodeType === 3) {
        const el = written(node.parentElement!, host);
        const text = (node as Text).data;
        if (text) into.push({ text, in: el, ...(el.closest("code") && host.contains(el.closest("code")) ? { code: true } : {}) });
        continue;
      }
      if (node.nodeType !== 1) continue;
      const el = node as Element;
      if (el.matches(OWN)) continue;
      if (atoms?.has(el)) into.push({ atom: "other", el });
      else if (el.matches(".katex, .katex-display")) into.push({ atom: "math", tex: tex(el), el });
      else if (el.localName === "img") into.push({ atom: "image", el });
      else if (el.localName === "br") into.push({ atom: "break", el });
      else if (el.localName === "input") continue;
      else if (el.localName.includes("-") || el.localName === "svg" || el.matches("sup:has(> [data-footnote-ref])")) into.push({ atom: "other", el });
      else if (el.localName === "a") {
        const link: Piece<Element>[] = [];
        walk(el, link);
        into.push({ link, el });
      } else walk(el, into);
    }
  };
  walk(host, out);
  return out;
}

export const depth = (host: Element) => (el: Element): number => {
  let n = 0;
  for (let e = written(el, host); e !== host && e.parentElement; e = written(e.parentElement, host)) n++;
  return n;
};
