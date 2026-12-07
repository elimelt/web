// Browser side of the Huffman figure: rebuilds the code when the text
// changes and steps through the merges.

import { enableControls, lookup, prefersReducedMotion } from "../../shared/dom";
import type { Huffman } from "./model";
import { PRESETS } from "./presets";
import { bits, build, counter, grid, MAX_CHARS, note, startState, stats, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.hb");
  if (!figure) return () => {};
  const { part, input, output, button } = lookup(figure);
  const select = figure.querySelector<HTMLSelectElement>('select[name="preset"]')!;
  const box = figure.querySelector<HTMLTextAreaElement>('textarea[name="text"]')!;
  const slider = input("k");
  const s: State = startState(figure.dataset.preset);
  let h: Huffman = build(s);
  s.k = h.merges.length;
  let timer = 0;
  let typing = 0;

  const drawStep = () => {
    const m = h.merges.length;
    s.k = Math.min(s.k, m);
    slider.max = String(m);
    slider.value = String(s.k);
    output("counter").textContent = counter(h, s.k);
    part("note").innerHTML = note(h, s.k);
    part("grid").innerHTML = grid(h, s.k);
    button("back").disabled = s.k === 0;
    button("next").disabled = s.k >= m;
    button("play").disabled = m === 0;
    button("play").textContent = timer ? "Pause" : "Play";
  };

  const rebuild = () => {
    h = build(s);
    s.k = h.merges.length;
    part("source").textContent =
      s.preset >= 0 ? PRESETS[s.preset].source : `Your own text${s.text.length > MAX_CHARS ? `, first ${MAX_CHARS} characters` : ""}.`;
    part("stats").innerHTML = stats(h);
    part("bits").innerHTML = bits(h, s.text);
    drawStep();
  };

  const stop = () => {
    if (timer) clearInterval(timer);
    timer = 0;
  };

  const play = () => {
    if (timer) return stop(), drawStep();
    if (s.k >= h.merges.length) s.k = 0;
    timer = window.setInterval(() => {
      if (s.k >= h.merges.length) stop();
      else s.k++;
      drawStep();
    }, prefersReducedMotion() ? 900 : 450);
    drawStep();
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.name === "play") return play();
    stop();
    if (b.name === "back") s.k = Math.max(0, s.k - 1);
    else if (b.name === "next") s.k = Math.min(h.merges.length, s.k + 1);
    drawStep();
  };

  const onInput = (event: Event) => {
    const t = event.target;
    if (t === slider) {
      stop();
      s.k = Number(slider.value);
      drawStep();
    } else if (t === box) {
      stop();
      s.text = box.value;
      s.preset = -1;
      select.value = "-1";
      clearTimeout(typing);
      typing = window.setTimeout(rebuild, 250);
    }
  };

  const onChange = (event: Event) => {
    if (event.target !== select) return;
    stop();
    const i = Number(select.value);
    if (i < 0) return;
    s.preset = i;
    s.text = PRESETS[i].text;
    box.value = s.text;
    rebuild();
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("input", onInput);
  figure.addEventListener("change", onChange);
  enableControls(figure);
  rebuild();
  return () => {
    stop();
    clearTimeout(typing);
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("change", onChange);
  };
}
