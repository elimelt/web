// Browser side: tap a written letter to see its lines, tap or drag over source
// letters to cover them, or type another date. The model runs again each time.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { decode, encode, read, type Model } from "./model.ts";
import { linesHtml, outputHtml, readout, sourceHtml } from "./render.ts";

const URL = "/ml/deep-learning/encoder-decoder-transformers-experiments/figure/model.bin.gz";

async function load(): Promise<Model> {
  const r = await fetch(URL);
  if (!r.ok) throw new Error(`${URL}: ${r.status}`);
  let bytes = new Uint8Array(await r.arrayBuffer());
  // Some servers inflate .gz files on the way.
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  }
  return decode(bytes);
}

/** Brings a row up to date without replacing its buttons, which would drop the focus and a finger's drag. */
function sync(row: HTMLElement, html: string): void {
  const next = document.createElement("template");
  next.innerHTML = html;
  const fresh = [...next.content.children];
  const tags = (els: Element[]) => els.map((e) => e.localName).join();
  if (tags(fresh) !== tags([...row.children])) return row.replaceChildren(next.content);
  fresh.forEach((el, i) => {
    const old = row.children[i];
    for (const { name, value } of el.attributes) if (old.getAttribute(name) !== value) old.setAttribute(name, value);
    if (old.innerHTML !== el.innerHTML) old.innerHTML = el.innerHTML;
  });
}

define("date-reader", (root) => {
  const text = part<HTMLInputElement>(root, "text");
  const source = part(root, "source");
  const target = part(root, "target");
  let model: Model | null = null;
  let covered = new Set<number>();
  let at = 0;
  let focus = 0;

  const draw = eachFrame(() => {
    if (!model) return;
    const view = read(model, text.value, covered);
    at = Math.max(0, Math.min(at, view.out.length - 1));
    focus = Math.max(0, Math.min(focus, view.src.length - 1));
    part(root, "stage").style.setProperty("--n", String(Math.max(1, view.src.length)));
    sync(source, sourceHtml(view, at, focus, true));
    sync(target, outputHtml(view, at, true));
    part(root, "lines").innerHTML = linesHtml(view, at);
    const { dropped } = encode(model, text.value);
    const skipped = dropped.length ? ` Skipped, because no training date contains it: ${[...new Set(dropped)].join(" ")}` : "";
    const note = part(root, "readout");
    note.innerHTML = readout(view, at);
    note.append(skipped);
  });

  const indexOf = (row: HTMLElement, el: Element | null) => {
    const b = el?.closest<HTMLButtonElement>("button");
    return b && row.contains(b) ? Number(b.value) : -1;
  };
  const set = (j: number, on: boolean) => {
    if (j < 0 || covered.has(j) === on) return;
    if (on) covered.add(j);
    else covered.delete(j);
    focus = j;
    draw();
  };

  // A press covers or uncovers; moving on does the same to the letters passed.
  let painting: boolean | null = null;
  source.addEventListener("pointerdown", (event) => {
    const j = indexOf(source, event.target as Element);
    if (!model || j < 0 || event.button) return;
    painting = !covered.has(j);
    set(j, painting);
  });
  addEventListener("pointermove", (event) => {
    if (painting !== null) set(indexOf(source, document.elementFromPoint(event.clientX, event.clientY)), painting);
  });
  for (const end of ["pointerup", "pointercancel"]) addEventListener(end, () => (painting = null));
  source.addEventListener("click", (event) => {
    // Clicks without a pointer come from the keyboard or a screen reader.
    const j = indexOf(source, event.target as Element);
    if (event.detail === 0 && j >= 0) set(j, !covered.has(j));
  });
  target.addEventListener("click", (event) => {
    const t = indexOf(target, event.target as Element);
    if (t < 0) return;
    at = t;
    draw();
  });
  for (const row of [source, target]) {
    row.addEventListener("keydown", (event) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      const i = indexOf(row, event.target as Element);
      const next = i < 0 || !step ? null : row.querySelector<HTMLElement>(`button[value="${i + step}"]`);
      if (!next) return;
      event.preventDefault();
      if (row === target) at = i + step!;
      else focus = i + step!;
      next.focus();
      draw();
    });
  }
  text.addEventListener("input", () => {
    covered = new Set();
    draw();
  });

  load().then(
    (m) => {
      model = m;
      enable(root);
      draw();
    },
    () => part(root, "readout").append(" The model did not load, so the figure shows this one answer only."),
  );

  return {
    /** "date|first-last covered, or nothing|letter written" */
    apply(state) {
      const [date, cover = "", letter = "0"] = state.split("|");
      text.value = date;
      covered = new Set();
      for (const span of cover.split(",").filter(Boolean)) {
        const [a, b = a] = span.split("-").map(Number);
        for (let j = a; j <= b; j++) covered.add(j);
      }
      at = Number(letter);
      draw();
    },
    target: () => part(root, "stage"),
  };
});
