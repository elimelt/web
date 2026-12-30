// The story model's next token after two texts, likeliest first:
//   node record.ts > tails.json
import { model } from "#lib/tiny-llama.node.ts";
import { piece, reshape, softmax } from "../story/model.ts";

const out = ["From that day", "Tom was very"].map((text) => {
  const { logits } = model.run(model.encode(text));
  const p = softmax(logits);
  const order = Array.from(p.keys()).sort((a, b) => p[b] - p[a]);
  const kept = reshape(logits, { temperature: 1, topP: 0.9 }).filter((x) => x > 0).length;
  return { text, kept, ten: order.slice(0, 10).reduce((s, i) => s + p[i], 0), p: order.slice(0, 32).map((i) => Number(p[i].toFixed(5))), pieces: order.slice(0, 32).map((i) => piece(model, i)) };
});
console.log(JSON.stringify(out));
