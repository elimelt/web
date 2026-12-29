// Browser side: every edit runs the text through the pattern again. The
// vocabulary is fetched when the figure is first used.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { PRESETS, Pattern, show, type Shown, type Vocab } from "./model.ts";
import { RegexError } from "./regex.ts";
import opening from "./opening.json" with { type: "json" };
import { saysHtml, stripHtml, tallyHtml } from "./render.ts";

const VOCAB = "/ml/serving-systems/structured-output-regex-mask/gpt2-vocab.json";
let loading: Promise<Vocab> | null = null;
const load = (): Promise<Vocab> =>
  (loading ??= fetch(VOCAB)
    .then((r) => (r.ok ? (r.json() as Promise<Vocab>) : Promise.reject(new Error(String(r.status)))))
    .catch((e) => {
      loading = null;
      throw e;
    }));

define("text-masks", (root) => {
  const pattern = part<HTMLInputElement>(root, "pattern");
  const text = part<HTMLInputElement>(root, "text");
  const presets = [...root.querySelectorAll<HTMLButtonElement>('button[name="preset"]')];
  let compiled: Pattern | null = null;
  let vocab: Vocab | null = null;
  let at = Number(root.querySelector<HTMLButtonElement>('button[name="at"][aria-pressed="true"]')?.value ?? 0);
  let shown = opening as unknown as Shown;

  const draw = eachFrame(() => {
    for (const b of presets) b.setAttribute("aria-pressed", String(PRESETS[Number(b.value)].pattern === pattern.value));
    if (vocab || pattern.value !== shown.pattern || text.value !== shown.text) {
      try {
        if (compiled?.source !== pattern.value) compiled = new Pattern(pattern.value);
        if (compiled.dfa.start < 0) throw new RegexError("the pattern matches no text");
        shown = show(compiled, text.value, vocab);
      } catch (e) {
        if (!(e instanceof RegexError)) throw e;
        root.classList.add("tm-stale");
        part(root, "tally").textContent = `Not a pattern yet: ${e.message}.`;
        return;
      }
    }
    root.classList.remove("tm-stale");
    at = Math.min(at, shown.states.length - 1);
    const strip = part(root, "strip");
    const focused = strip.contains(document.activeElement);
    strip.innerHTML = stripHtml(shown, at);
    part(root, "tally").innerHTML = tallyHtml(shown);
    part(root, "says").innerHTML = saysHtml(shown, at);
    enable(root);
    if (focused) strip.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
  });
  const start = () => {
    if (vocab) return;
    load().then(
      (v) => {
        vocab = v;
        draw();
      },
      () => {
        part(root, "says").textContent = "The vocabulary did not load, so the tokens can’t be counted.";
      },
    );
  };
  const set = (p: string, t: string, look = t.length) => {
    pattern.value = p;
    text.value = t;
    at = [...t.slice(0, look)].length;
    start();
    draw();
  };
  root.addEventListener("focusin", start);
  root.addEventListener("input", (event) => {
    if (event.target === text) at = [...text.value.slice(0, text.selectionStart ?? undefined)].length;
    start();
    draw();
  });
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (b?.name === "preset") set(PRESETS[Number(b.value)].pattern, PRESETS[Number(b.value)].text);
    if (b?.name === "at") {
      at = Number(b.value);
      draw();
    }
  });
  enable(root);
  // From the text of the note: look at the end of the name, where one state has come back many times.
  return { apply: (t) => set(PRESETS[0].pattern, t, t.lastIndexOf('",')) };
});
