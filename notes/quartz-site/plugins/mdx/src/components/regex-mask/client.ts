// Browser side of the regex mask figure. Editing the regex recompiles the
// automaton; editing the output, or clicking an allowed token, moves the
// current state; the token panel walks the whole GPT-2 vocabulary from that
// state once the vocabulary has loaded. Hovering or focusing a token traces
// its walk through the drawn automaton.

import { enableControls, frameScheduler, instancePrefix, lookup, whenVisible } from "../../shared/dom";
import { mask } from "./model";
import { INITIALS, PRESETS, dfaSvg, initialState, panelHtml, position, statusHtml, summarize, tryCompile, type Compiled, type State } from "./render";

let cached: Promise<(string | null)[]> | null = null;

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.regex-mask");
  if (!figure) return () => {};
  const { part, input } = lookup(figure);
  const regexBox = input("regex");
  const outputBox = input("output");
  const presetBox = figure.querySelector<HTMLSelectElement>('select[name="preset"]')!;
  const s: State = initialState({ preset: figure.dataset.preset });
  let vocab: (string | null)[] | null = null;
  let compiled: Compiled = tryCompile(s.regex);
  let alive = true;
  const marker = instancePrefix("regex-mask-arrow");

  const draw = () => {
    if (!compiled.ok) {
      part("dfa").innerHTML = "";
      part("status").textContent = compiled.error;
      part("panel").innerHTML = vocab ? `<p class="regex-mask-counts">No automaton, so no mask.</p>` : panelHtml(null, false);
      return;
    }
    const dfa = compiled.dfa;
    const pos = position(dfa, s.output);
    part("dfa").innerHTML = dfaSvg(dfa, pos, marker);
    part("status").innerHTML = statusHtml(dfa, pos, s.output);
    // Until the vocabulary arrives, a preset's own starting state keeps the panel the build computed.
    const preset = PRESETS[s.preset];
    const built = preset && preset.regex === s.regex && preset.output === s.output ? INITIALS[s.preset] : null;
    part("panel").innerHTML = panelHtml(vocab ? summarize(mask(dfa, pos.state, vocab), vocab) : built, false, dfa, pos.state);
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onInput = (event: Event) => {
    const t = event.target as HTMLInputElement | HTMLSelectElement;
    if (t === regexBox) {
      s.regex = regexBox.value;
      compiled = tryCompile(s.regex);
    } else if (t === outputBox) s.output = outputBox.value;
    else if (t === presetBox) {
      const p = PRESETS[presetBox.value];
      s.preset = presetBox.value;
      s.regex = regexBox.value = p.regex;
      s.output = outputBox.value = p.output;
      compiled = tryCompile(s.regex);
    } else return;
    schedule();
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="tok"]');
    if (!b || b.disabled || !figure.contains(b)) return;
    s.output += b.dataset.text ?? "";
    outputBox.value = s.output;
    draw();
    // Keep keyboard focus in the panel after it is redrawn.
    part("panel").querySelector<HTMLButtonElement>('button[name="tok"]')?.focus();
  };

  /** Marks the states and edges along a token's walk. */
  const trace = (b: HTMLElement | null) => {
    for (const el of part("dfa").querySelectorAll(".regex-mask-on")) el.classList.remove("regex-mask-on");
    const path = b?.dataset.path?.split(" ").filter(Boolean).map(Number) ?? [];
    path.forEach((q, i) => {
      part("dfa").querySelector(`[data-state="${q}"]`)?.classList.add("regex-mask-on");
      if (i > 0) for (const el of part("dfa").querySelectorAll(`[data-edge="${path[i - 1]}-${q}"]`)) el.classList.add("regex-mask-on");
    });
  };
  const onOver = (event: Event) => trace((event.target as Element).closest<HTMLElement>('button[name="tok"]'));
  const onOut = () => trace(null);

  const panel = part("panel");
  figure.addEventListener("input", onInput);
  figure.addEventListener("click", onClick);
  panel.addEventListener("pointerover", onOver);
  panel.addEventListener("focusin", onOver);
  panel.addEventListener("pointerleave", onOut);
  panel.addEventListener("focusout", onOut);
  enableControls(figure);
  // Back and forward navigation can restore edited fields.
  s.regex = regexBox.value;
  s.output = outputBox.value;
  compiled = tryCompile(s.regex);
  draw();

  let started = false;
  const start = () => {
    started = true;
    cached ??= fetch(figure.dataset.src ?? "").then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    });
    cached
      .then((v) => {
        if (!alive) return;
        vocab = v;
        draw();
      })
      .catch((e: unknown) => {
        cached = null;
        if (alive) panel.insertAdjacentHTML("afterbegin", `<p class="regex-mask-counts">The vocabulary did not load (${(e as Error).message}); the counts shown are for the starting example.</p>`);
      });
  };
  const stop = whenVisible(figure, (v) => {
    if (v && !started) start();
  });

  return () => {
    alive = false;
    stop();
    cancel();
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("click", onClick);
    panel.removeEventListener("pointerover", onOver);
    panel.removeEventListener("focusin", onOver);
    panel.removeEventListener("pointerleave", onOut);
    panel.removeEventListener("focusout", onOut);
  };
}
