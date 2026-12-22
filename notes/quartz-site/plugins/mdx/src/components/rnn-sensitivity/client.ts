// Browser side of the RNN sensitivity figure: fetches the two trained models
// when the figure first scrolls into view, then reruns the forward pass on
// every edit of the text and backpropagates from the chosen endpoint.

import { enableControls, frameScheduler, lookup, whenVisible } from "../../shared/dom";
import { decode, encode, forward, sensitivity, type Models, type Net } from "./model";
import { MAX_CHARS, chart, readout, tape, type ModelView, type View } from "./render";

let cached: Promise<Models> | null = null;

async function fetchModels(url: string): Promise<Models> {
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
  const figure = root.querySelector<HTMLElement>("figure.rnn-sensitivity");
  if (!figure) return () => {};
  const { part, input } = lookup(figure);
  const text = input("text");
  const tapeEl = part("tape");
  let models: Models | null = null;
  let ids: number[] = [];
  let kept = "";
  let dropped = 0;
  let end = 0;
  let runs: { vanilla: ReturnType<typeof forward>; lstm: ReturnType<typeof forward> } | null = null;
  let focusTape = false;

  const view = (): View | null => {
    if (!models || !runs || !ids.length) return null;
    const typed = end + 1 < ids.length;
    const mv = (net: Net, steps: ReturnType<typeof forward>): ModelView => {
      const s = sensitivity(net, ids, end, typed ? ids[end + 1] : undefined, steps);
      const order = Array.from(s.probs.keys()).sort((a, b) => s.probs[b] - s.probs[a]).slice(0, 3);
      return { ratio: s.ratio, top: order.map((i) => [models!.chars[i], s.probs[i]]), target: models!.chars[s.target], typed };
    };
    return { text: kept, end, vanilla: mv(models.vanilla, runs.vanilla), lstm: mv(models.lstm, runs.lstm), dropped };
  };

  const draw = () => {
    const v = view();
    if (!v) {
      tapeEl.innerHTML = "";
      part("status").textContent = models ? "Type some text." : part("status").textContent;
      return;
    }
    tapeEl.innerHTML = tape(v);
    for (const b of tapeEl.querySelectorAll("button")) b.disabled = false;
    part("chart").innerHTML = chart(v);
    part("readout").innerHTML = readout(v);
    part("status").textContent = "Click a character to move the endpoint.";
    if (focusTape) tapeEl.querySelector<HTMLButtonElement>(".rnn-sensitivity-end")?.focus();
  };
  const frame = frameScheduler(draw);

  const retext = () => {
    if (!models) return;
    const e = encode(models.chars, text.value.slice(0, MAX_CHARS));
    ids = e.ids;
    kept = e.kept;
    dropped = e.dropped;
    end = Math.max(0, ids.length - 1);
    runs = ids.length ? { vanilla: forward(models.vanilla, ids), lstm: forward(models.lstm, ids) } : null;
    frame.schedule();
  };

  const setEnd = (i: number, focus: boolean) => {
    if (!ids.length) return;
    end = Math.max(0, Math.min(ids.length - 1, i));
    focusTape = focus;
    frame.schedule();
  };

  const onInput = () => {
    focusTape = false;
    retext();
  };
  const onClick = (event: MouseEvent) => {
    const cell = (event.target as Element).closest<HTMLElement>(".rnn-sensitivity-cell");
    if (cell) setEnd(Number(cell.dataset.i), true);
  };
  const onKey = (event: KeyboardEvent) => {
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -10, ArrowDown: 10 };
    if (event.key in moves) setEnd(end + moves[event.key], true);
    else if (event.key === "Home") setEnd(0, true);
    else if (event.key === "End") setEnd(ids.length - 1, true);
    else return;
    event.preventDefault();
  };

  const stopVisible = whenVisible(figure, (visible) => {
    if (!visible || cached) {
      if (visible && cached && !models) cached.then(ready, fail);
      return;
    }
    part("status").textContent = "Loading the trained weights…";
    cached = fetchModels(figure.dataset.src ?? "");
    cached.then(ready, fail);
  });
  function ready(m: Models) {
    if (models) return;
    models = m;
    enableControls(figure);
    retext();
  }
  function fail(e: unknown) {
    part("status").textContent = `The weights did not load (${e instanceof Error ? e.message : String(e)}); the marks show the opening text, computed at build time.`;
  }

  text.addEventListener("input", onInput);
  tapeEl.addEventListener("click", onClick);
  tapeEl.addEventListener("keydown", onKey);
  return () => {
    stopVisible();
    text.removeEventListener("input", onInput);
    tapeEl.removeEventListener("click", onClick);
    tapeEl.removeEventListener("keydown", onKey);
    frame.cancel();
  };
}
