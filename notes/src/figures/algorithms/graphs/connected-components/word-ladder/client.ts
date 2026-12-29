// Browser side: fetches the word list at the first use, labels its components
// once, and answers every pair of words from the labels.

import { define, enable, part } from "#lib/figure.ts";
import { ask, build, type WordGraph } from "./model.ts";
import { homeHtml, wayHtml } from "./render.ts";

const URL = "/algorithms/graphs/connected-components-experiments/five-letter-words.txt";
let loading: Promise<WordGraph> | undefined;

function load(): Promise<WordGraph> {
  loading ??= fetch(URL)
    .then((r) => {
      if (!r.ok) throw new Error(`${URL}: ${r.status}`);
      return r.text();
    })
    .then(build);
  loading.catch(() => (loading = undefined));
  return loading;
}

define("word-ladder", (root) => {
  const from = part<HTMLInputElement>(root, "from");
  const to = part<HTMLInputElement>(root, "to");
  const out = part(root, "out");

  const draw = async () => {
    const words: [string, string] = [from.value, to.value].map((w) => w.toLowerCase().replace(/[^a-z]/g, "")) as [string, string];
    try {
      const g = await load();
      const answer = ask(g, ...words);
      part(root, "home-from").innerHTML = homeHtml(answer.ends[0]);
      part(root, "home-to").innerHTML = homeHtml(answer.ends[1]);
      out.innerHTML = wayHtml(answer);
    } catch {
      out.innerHTML = `<p class="wl-none">The word list didn't load. Type again to retry.</p>`;
    }
  };

  enable(root);
  for (const el of [from, to]) {
    el.addEventListener("focus", () => {
      el.select();
      load().catch(() => {});
    });
    el.addEventListener("input", draw);
  }
  return {
    /** Two words with a space between them. */
    apply(state) {
      [from.value, to.value] = state.split(" ");
      draw();
    },
  };
});
