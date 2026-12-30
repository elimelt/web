// Browser side: the model writes the story anew whenever a knob moves, a few
// tokens per frame, so that the page stays responsive.

import { define, enable, part } from "#lib/figure.ts";
import { type TinyLlama, loadTinyLlama } from "#lib/tiny-llama.ts";
import { type Knobs, piece, write } from "./model.ts";
import { MOST, type Told, barsSvg, readout, temperature, textHtml, topP } from "./render.ts";

define("decoding-story", (root) => {
  const prompt = part<HTMLInputElement>(root, "prompt");
  const heat = part<HTMLInputElement>(root, "temperature");
  const mass = part<HTMLInputElement>(root, "topP");
  const again = part<HTMLButtonElement>(root, "again");
  let model: TinyLlama | null = null;
  let seed = 1;
  let run = 0;

  const show = (told: Told, done: boolean) => {
    part(root, "text").innerHTML = textHtml(told);
    part(root, "bars").innerHTML = barsSvg(told);
    if (done) part(root, "read").innerHTML = readout(told);
  };
  const tell = () => {
    const knobs: Knobs = { temperature: Number(heat.value), topP: Number(mass.value) };
    part<HTMLOutputElement>(root, "t").value = temperature(knobs.temperature);
    part<HTMLOutputElement>(root, "tp").value = topP(knobs.topP!);
    heat.setAttribute("aria-valuetext", temperature(knobs.temperature));
    mass.setAttribute("aria-valuetext", topP(knobs.topP!));
    // At temperature 0 one token has all the probability: nothing to cut or to draw.
    mass.disabled = again.disabled = !model || knobs.temperature === 0;
    if (!model) return;
    const mine = ++run;
    const m = model;
    const told: Told = { prompt: prompt.value.trim(), pieces: [], tokens: [], p: [] };
    const story = write(m, told.prompt, knobs, seed, MOST);
    const frame = () => {
      if (mine !== run) return;
      const until = performance.now() + 12;
      let step = story.next();
      while (!step.done) {
        told.tokens.push(step.value.token);
        told.pieces.push(piece(m, step.value.token));
        told.p.push(step.value.p);
        if (performance.now() > until) break;
        step = story.next();
      }
      show(told, !!step.done);
      if (!step.done) requestAnimationFrame(frame);
    };
    frame();
  };

  for (const i of [prompt, heat, mass]) i.addEventListener("input", tell);
  again.addEventListener("click", () => {
    seed++;
    tell();
  });
  loadTinyLlama().then(
    (m) => {
      model = m;
      enable(root);
      tell();
    },
    () => part(root, "read").append(" The model did not load, so this is one recorded story."),
  );
  return {
    /** "temperature top-p", with an opening after it if it should change. */
    apply(state) {
      const [t, p, ...words] = state.split(" ");
      heat.value = t;
      mass.value = p;
      seed = 1; // the text quotes these stories
      if (words.length) prompt.value = words.join(" ");
      tell();
    },
  };
});
