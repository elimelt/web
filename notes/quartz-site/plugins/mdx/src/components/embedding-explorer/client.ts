// Browser side of the word embedding explorer: loads the quantized vectors
// once, then recomputes neighbours and analogies as the inputs change.

import { enableControls, frameScheduler, instancePrefix, lookup, whenVisible } from "../../shared/dom";
import { esc } from "../../shared/format";
import { accuracy, analogy, decode, lookupWord, neighbours, type Accuracy, type Embeddings } from "./model";
import { accuracyText, list, ranksText } from "./render";

let cached: Promise<{ e: Embeddings; acc: { excl: Acc; incl: Acc } }> | null = null;
type Acc = { correct: number; total: number; top_is_query: number; top_is_c: number; top_is_b: number; only_c: number };

const toAcc = (a: Accuracy): Acc => ({ correct: a.correct, total: a.total, top_is_query: a.topIsQuery, top_is_c: a.topIsC, top_is_b: a.topIsB, only_c: a.onlyC });

async function fetchVectors(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  let bytes = new Uint8Array(await res.arrayBuffer());
  // Some servers decompress .gz files on the way, so only inflate real gzip data.
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  const e = decode(bytes);
  return { e, acc: { excl: toAcc(accuracy(e, true)), incl: toAcc(accuracy(e, false)) } };
}

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.ee");
  if (!figure) return () => {};
  const { input, part } = lookup(figure);
  const src = figure.dataset.src ?? "";
  let data: { e: Embeddings; acc: { excl: Acc; incl: Acc } } | null = null;

  const missing = (w: string, e: Embeddings) => `“${esc(w.trim())}” is not among the ${e.n.toLocaleString("en-US")} words.`;

  const draw = () => {
    if (!data) return;
    const { e, acc } = data;
    const w = input("word").value;
    const wi = lookupWord(e, w);
    if (wi === undefined) {
      part("nn").innerHTML = "";
      part("nn-note").innerHTML = w.trim() ? missing(w, e) : "";
    } else {
      part("nn").innerHTML = list(neighbours(e, wi, 10).map((s) => [e.words[s.idx], s.cos]));
      part("nn-note").innerHTML = "";
    }
    const q = ["a", "b", "c"].map((n) => input(n).value);
    const qi = q.map((x) => lookupWord(e, x));
    const exclude = input("exclude").checked;
    const bad = q.find((x, i) => qi[i] === undefined);
    if (bad !== undefined) {
      part("an").innerHTML = "";
      part("an-note").innerHTML = bad.trim() ? missing(bad, e) : "Enter three words.";
    } else {
      const [a, b, c] = qi as number[];
      const res = analogy(e, a, b, c, 5, exclude);
      const words = [a, b, c].map((i) => e.words[i]) as [string, string, string];
      part("an").innerHTML = list(res.top.map((s) => [e.words[s.idx], s.cos]), words);
      part("an-note").innerHTML = ranksText(words, res.queryRanks);
    }
    part("acc").innerHTML = accuracyText(acc, exclude);
  };

  const { schedule, cancel } = frameScheduler(draw);
  const onInput = () => schedule();
  const onClick = (ev: Event) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!btn || !figure.contains(btn)) return;
    if (btn.dataset.word) input("word").value = btn.dataset.word;
    if (btn.dataset.q) {
      const [a, b, c] = btn.dataset.q.split(" ");
      input("a").value = a;
      input("b").value = b;
      input("c").value = c;
    }
    schedule();
  };
  figure.addEventListener("input", onInput);
  figure.addEventListener("change", onInput);
  figure.addEventListener("click", onClick);

  let alive = true;
  let started = false;
  const start = () => {
    started = true;
    cached ??= fetchVectors(src);
    cached.then(onData).catch(onError);
  };
  const onData = (d: { e: Embeddings; acc: { excl: Acc; incl: Acc } }) => {
    if (!alive || data) return;
    data = d;
    // Suggest the vocabulary in the text inputs.
    const id = instancePrefix("ee-words");
    const dl = document.createElement("datalist");
    dl.id = id;
    dl.innerHTML = d.e.words.map((w) => `<option value="${esc(w)}"></option>`).join("");
    figure.appendChild(dl);
    for (const n of ["word", "a", "b", "c"]) input(n).setAttribute("list", id);
    enableControls(figure);
    draw();
  };
  const onError = (err: unknown) => {
    cached = null;
    if (alive) part("acc").textContent = `The vectors did not load (${(err as Error).message}).`;
  };
  // The vectors (about 100 KB) load when the figure first comes into view.
  const stopWatching = whenVisible(figure, (visible) => {
    if (visible && !started) start();
  });

  return () => {
    alive = false;
    stopWatching();
    cancel();
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("change", onInput);
    figure.removeEventListener("click", onClick);
    figure.querySelector("datalist")?.remove();
  };
}
