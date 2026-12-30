// Records the story the page shows before its script runs:
//   node record.ts > opening.json
import { model } from "#lib/tiny-llama.node.ts";
import { piece, write } from "./model.ts";

const START = { prompt: "Mom said", temperature: 0 };
const steps = [...write(model, START.prompt, START, 1, 200)];
console.log(JSON.stringify({ prompt: START.prompt, tokens: steps.map((s) => s.token), pieces: steps.map((s) => piece(model, s.token)), p: steps.map((s) => Number(s.p.toFixed(3))) }));
