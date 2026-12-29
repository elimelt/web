// Browser side: both networks read the typed text and send a gradient back
// through it. Their weights are fetched when the reader first asks for them.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { decode, encode, sensitivity, type Models } from "./model.ts";
import { chart, readout } from "./render.ts";

const WEIGHTS = "/ml/deep-learning/recurrent-neural-networks-experiments/figure/weights8.bin";
let loading: Promise<Models> | undefined;
const load = (): Promise<Models> =>
  (loading ??= fetch(WEIGHTS)
    .then((r) => {
      if (!r.ok) throw new Error(`${WEIGHTS}: ${r.status}`);
      return r.arrayBuffer();
    })
    .then((b) => decode(new Uint8Array(b))));

define("reach-tape", (root) => {
  const text = part<HTMLInputElement>(root, "text");
  const note = part(root, "readout");
  let nets: Models | null = null;

  const draw = eachFrame(() => {
    if (!nets) return;
    const { ids, kept, dropped } = encode(nets.chars, text.value);
    const end = ids.length - 1;
    const of = (net: "vanilla" | "lstm") => (end < 0 ? [] : sensitivity(nets![net], ids, end).ratio);
    const view = { text: kept, vanilla: of("vanilla"), lstm: of("lstm") };
    part(root, "chart").innerHTML = chart(view);
    note.innerHTML = readout(view) + (dropped ? " Letters that the networks never saw in training are left out." : "");
  });
  const wake = () => {
    if (nets) return draw();
    load().then(
      (m) => {
        nets = m;
        draw();
      },
      () => {
        loading = undefined;
        note.textContent = "The networks did not load, so this shows the opening text.";
      },
    );
  };
  enable(root);
  text.addEventListener("focus", () => void load().catch(() => (loading = undefined)));
  text.addEventListener("input", wake);
  return {
    /** The text to read; "a*51" is a run of one letter. */
    apply(state) {
      const run = /^(.)\*(\d+)$/.exec(state);
      text.value = run ? run[1].repeat(Number(run[2])) : state;
      wake();
    },
  };
});
