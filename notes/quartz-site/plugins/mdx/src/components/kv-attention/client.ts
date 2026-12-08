// Browser side of the causal attention and KV-cache figure: loads the int8
// weights (about 100 KB) when the figure first scrolls into view, then reruns
// the model whenever the prompt changes and redraws on every control.

import { enableControls, frameScheduler, lookup, whenVisible } from "../../shared/dom";
import { cacheError, decode, encode, generate, type Model, type Run } from "./model";
import { MAX_PROMPT, cacheText, glyph, matrix, readout, stepLabel } from "./view";

let cached: Promise<Model> | null = null;

async function fetchModel(url: string): Promise<Model> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  let bytes = new Uint8Array(await res.arrayBuffer());
  // Some servers decompress .gz files on the way, so only inflate real gzip data.
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return decode(bytes);
}

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.ka");
  if (!figure) return () => {};
  const { input, output, part } = lookup(figure);
  const step = input("step");
  const G = Number(step.max);
  let model: Model | null = null;
  let run: Run | null = null;
  let err: number | null = null;
  let prompt = "";
  let layer = Number(figure.querySelector<HTMLButtonElement>('button[name="layer"][aria-pressed="true"]')?.dataset.v ?? 0);
  let head = Number(figure.querySelector<HTMLButtonElement>('button[name="head"][aria-pressed="true"]')?.dataset.v ?? 0);

  const rerun = () => {
    if (!model) return;
    const text = input("prompt").value.slice(0, MAX_PROMPT);
    if (text === prompt && run) return;
    prompt = text;
    const { ids, dropped } = encode(model, text);
    const notes: string[] = [];
    if (dropped.length) notes.push(`Dropped ${[...new Set(dropped)].map((c) => `‘${glyph(c)}’`).join(", ")}: not in the model's alphabet.`);
    if (!ids.length) {
      run = null;
      notes.push("Type at least one character.");
    } else {
      run = generate(model, ids, G);
      err = cacheError(model, run.ids);
    }
    part("note").textContent = notes.join(" ");
  };

  const draw = () => {
    rerun();
    const k = Number(step.value);
    const label = stepLabel(k);
    output("step-out").value = label;
    step.setAttribute("aria-valuetext", label);
    for (const b of figure.querySelectorAll<HTMLButtonElement>("button[name]")) {
      const v = Number(b.dataset.v);
      b.setAttribute("aria-pressed", String(b.name === "layer" ? v === layer : v === head));
    }
    if (!model || !run) return;
    const view = { chars: model.chars, ids: run.ids, P: run.P, G: run.G, next: run.next, rows: run.rows[layer][head], top: run.top, step: k, layer, head };
    part("chart").innerHTML = matrix(view);
    part("readout").innerHTML = readout(view, cacheText(err));
  };

  const { schedule, cancel } = frameScheduler(draw);
  const onInput = () => schedule();
  const onClick = (ev: Event) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("button[name]");
    if (!b || !figure.contains(b)) return;
    if (b.name === "layer") layer = Number(b.dataset.v);
    if (b.name === "head") head = Number(b.dataset.v);
    schedule();
  };
  figure.addEventListener("input", onInput);
  figure.addEventListener("click", onClick);

  let alive = true;
  let started = false;
  const start = () => {
    started = true;
    cached ??= fetchModel(figure.dataset.src ?? "");
    cached
      .then((m) => {
        if (!alive || model) return;
        model = m;
        enableControls(figure);
        draw();
      })
      .catch((e: unknown) => {
        cached = null;
        if (alive) part("note").textContent = `The model did not load (${(e as Error).message}).`;
      });
  };
  const stopWatching = whenVisible(figure, (isVisible) => {
    if (isVisible && !started) start();
  });

  return () => {
    alive = false;
    stopWatching();
    cancel();
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("click", onClick);
  };
}
