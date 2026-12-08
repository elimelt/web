// Browser side of the cross-attention figure: loads the int8 weights when the
// figure first scrolls into view, reruns greedy decoding whenever the source
// changes, and redraws on every control.

import { enableControls, frameScheduler, lookup, whenVisible } from "../../shared/dom";
import { EOS, agreement, decode, encode, generate, type Model, type Run } from "./model";
import { MAX_SRC, checkText, crossMatrix, noteText, outputText, readout, selfMatrix, stepLabel } from "./view";

let cached: Promise<Model> | null = null;

async function fetchModel(url: string): Promise<Model> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  let bytes = new Uint8Array(await res.arrayBuffer());
  // Some servers decompress .gz files on the way, so only inflate real gzip data.
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return decode(bytes);
}

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.xa");
  if (!figure) return () => {};
  const { input, output, part } = lookup(figure);
  const step = input("step");
  let model: Model | null = null;
  let run: Run | null = null;
  let err: number | null = null;
  let text: string | null = null;
  const pressed = (name: string) =>
    Number(figure.querySelector<HTMLButtonElement>(`button[name="${name}"][aria-pressed="true"]`)?.dataset.v ?? 0);
  let layer = pressed("layer");
  let head = pressed("head");

  const rerun = () => {
    if (!model) return;
    const src = input("src").value.slice(0, MAX_SRC);
    if (src === text) return;
    text = src;
    const { ids, dropped } = encode(model, src);
    run = ids.length ? generate(model, ids) : null;
    err = run ? agreement(model, run) : null;
    const ended = !run || run.out[run.out.length - 1] === EOS;
    part("note").textContent = noteText(dropped, !ids.length, run ? run.out.length : 0, ended);
    // A slider at its last step stays at the last step of the new run.
    const atEnd = step.value === step.max;
    step.max = String(run ? run.out.length : 0);
    if (atEnd || Number(step.value) > Number(step.max)) step.value = step.max;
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
    if (!model) return;
    if (!run) {
      const empty = { chars: model.chars, src: [], out: [], top: [], self: [], cross: [], step: 0, layer, head };
      output("iso").value = "";
      part("cross").innerHTML = crossMatrix(empty);
      part("self").innerHTML = selfMatrix(empty);
      part("readout").innerHTML = "";
      return;
    }
    const view = { chars: model.chars, src: run.src, out: run.out, top: run.top, self: run.self[layer][head], cross: run.cross[layer][head], step: k, layer, head };
    output("iso").value = outputText(view);
    part("cross").innerHTML = crossMatrix(view);
    part("self").innerHTML = selfMatrix(view);
    part("readout").innerHTML = readout(view, checkText(err));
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
