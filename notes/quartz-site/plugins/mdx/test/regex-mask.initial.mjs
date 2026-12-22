// Writes initial.json, the token panel the build renders for each preset of
// the regex mask figure, from the real GPT-2 vocabulary. The tests check
// that the file still matches. Run from notes/quartz-site/plugins/mdx:
//   node test/regex-mask.initial.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { load } from "./load.mjs";

const dir = new URL("../../../../content/ml/serving-systems/structured-output-regex-mask/", import.meta.url);
writeFileSync(new URL("initial.json", dir), JSON.stringify({ json: null }));
const m = await load("components/regex-mask/model.ts");
const r = await load("components/regex-mask/render.ts");
const vocab = JSON.parse(readFileSync(new URL("gpt2-vocab.json", dir), "utf8"));
const out = {};
for (const [k, p] of Object.entries(r.PRESETS)) {
  const dfa = m.compile(p.regex);
  const w = m.walk(dfa, dfa.start, p.output);
  out[k] = r.summarize(m.mask(dfa, w.state, vocab), vocab);
}
writeFileSync(new URL("initial.json", dir), JSON.stringify(out));
console.log(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.allowed])));
