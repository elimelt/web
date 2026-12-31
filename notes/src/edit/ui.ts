// Small makers of the editor's own elements.
export function node<K extends keyof HTMLElementTagNameMap>(tag: K, name = "", ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (name) e.className = name;
  e.append(...kids);
  return e;
}

export function icon(path: string): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", path);
  svg.append(p);
  return svg;
}

/** A button. Pressing it leaves the selection on the page as it is. */
export function button(words: string, act: () => void, sign?: SVGElement): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  if (sign) b.append(sign);
  if (!sign) b.append(words);
  else b.title = words;
  b.addEventListener("pointerdown", (e) => e.preventDefault());
  b.addEventListener("mousedown", (e) => e.preventDefault());
  b.addEventListener("click", act);
  return b;
}

let box: HTMLElement | undefined;
let timer = 0;
/** One line at the foot of the page, for a few seconds. */
export function say(words: string, act?: { words: string; do: () => void }): void {
  box ??= document.body.appendChild(Object.assign(node("div", "ed ed-say"), { role: "status" }));
  // Over an open dialog too.
  (document.querySelector("dialog.ed-panel[open]") ?? document.body).append(box);
  clearTimeout(timer);
  const hide = () => delete box!.dataset.on;
  box.replaceChildren(words, ...(act ? [button(act.words, () => (hide(), act.do()))] : []));
  box.dataset.on = "";
  timer = window.setTimeout(hide, act ? 7000 : 4500);
}

/** Grows a text box with its words. */
export function grow(area: HTMLTextAreaElement): void {
  const fit = () => {
    if (CSS.supports("field-sizing", "content")) return;
    area.style.height = "auto";
    area.style.height = `${area.scrollHeight + 2}px`;
  };
  area.addEventListener("input", fit);
  requestAnimationFrame(fit);
}
