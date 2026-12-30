// Browser side: two sliders cut the grid, a button takes out the largest
// number, and the layer is rounded and multiplied again.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { CHANNELS, MAX_OUT, START, WORDS, loadLayer, view, type Cut, type Format, type Layer } from "./model.ts";
import { bars, borders, channelsLabel, keptField, loudMarks, names, readout, wordsLabel } from "./render.ts";

const DATA = "/ml/serving-systems/quantization/outlier-layer.json";

define("ql-shared-scale", (root) => {
  const words = part<HTMLInputElement>(root, "words");
  const channels = part<HTMLInputElement>(root, "channels");
  const formats = [...root.querySelectorAll<HTMLInputElement>('input[name="format"]')];
  let layer: Layer | null = null;
  let out = 0;

  const cut = (): Cut => ({
    words: WORDS[Number(words.value)],
    channels: CHANNELS[Number(channels.value)],
    format: formats.find((f) => f.checked)!.value as Format,
    out,
  });
  const draw = eachFrame(() => {
    if (!layer) return;
    const v = view(layer, cut());
    const focus = document.activeElement instanceof HTMLButtonElement && root.contains(document.activeElement) ? document.activeElement.name : "";
    for (const [input, label] of [[words, wordsLabel(v.cut.words)], [channels, channelsLabel(v.cut.channels)]] as const) {
      part<HTMLOutputElement>(root, `${input.name}-out`).value = label;
      input.setAttribute("aria-valuetext", label);
    }
    part(root, "names").innerHTML = names(layer, v, true);
    part(root, "kept").innerHTML = keptField(layer, v);
    part(root, "cuts").innerHTML = borders(layer, v);
    part(root, "loud").innerHTML = loudMarks(layer, v);
    part(root, "bars").innerHTML = bars(v);
    part(root, "readout").innerHTML = readout(v);
    if (focus) (root.querySelector<HTMLButtonElement>(`button[name="${focus}"]`) ?? root.querySelector<HTMLButtonElement>('button[name="take"]'))?.focus({ preventScroll: true });
  });

  root.addEventListener("input", draw);
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    out = b.name === "back" ? 0 : Math.min(MAX_OUT, out + 1);
    draw();
  });
  fetch(DATA)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then(
      (d) => {
        layer = loadLayer(d);
        enable(root);
        draw();
      },
      () => part(root, "readout").append(" The data did not load, so the controls are disabled."),
    );
  return {
    /** "words channels format taken-out", the last two optional. */
    apply(state) {
      const [w, c, format = START.format, o = "0"] = state.split(" ");
      words.value = String(WORDS.indexOf(Number(w)));
      channels.value = String(CHANNELS.indexOf(Number(c)));
      for (const f of formats) f.checked = f.value === format;
      out = Number(o);
      draw();
    },
  };
});
