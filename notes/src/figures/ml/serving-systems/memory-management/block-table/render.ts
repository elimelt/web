// A still drawing: one request's KV cache in order, and the blocks that hold them.

export const BLOCK = 16;
/** The request drawn: a prompt of 24 tokens and 17 tokens of answer so far. */
export const PROMPT = 24;
export const LENGTH = 41;
export const TABLE = [2, 5, 0];
const FREE = [6];
const SLOTS = 8;

const W = 44;
const H = 26;
const TOP = 48;
const LOW = 128;
const X0 = 4;
/** Left edge of the request's own blocks. */
const X1 = X0 + 2.5 * W;

const f = (x: number): string => String(Math.round(x * 100) / 100);

/** One block of the request: prompt, answer and the part not written yet. */
function filled(x: number, y: number, k: number): string {
  const from = k * BLOCK;
  const prompt = Math.max(0, Math.min(PROMPT - from, BLOCK));
  const all = Math.max(0, Math.min(LENGTH - from, BLOCK));
  const u = W / BLOCK;
  return `<rect class="bt-empty" x="${f(x)}" y="${y}" width="${W}" height="${H}"/><rect class="bt-prompt" x="${f(x)}" y="${y}" width="${f(prompt * u)}" height="${H}"/><rect class="bt-answer" x="${f(x + prompt * u)}" y="${y}" width="${f((all - prompt) * u)}" height="${H}"/><rect class="bt-edge" x="${f(x)}" y="${y}" width="${W}" height="${H}"/>`;
}

const text = (x: number, y: number, words: string | number, kind = ""): string => `<text class="bt-text${kind}" x="${f(x)}" y="${f(y)}" font-size="12">${words}</text>`;

export function render(): string {
  const own = TABLE.map((_, k) => filled(X1 + k * W, TOP, k)).join("");
  const wires = TABLE.map((b, k) => {
    const a = X1 + (k + 0.5) * W;
    const z = X0 + (b + 0.5) * W;
    return `<path class="bt-wire" d="M${f(a)} ${TOP + H}C${f(a)} ${TOP + H + 28} ${f(z)} ${LOW - 28} ${f(z)} ${LOW}"/>`;
  }).join("");
  const slots = Array.from({ length: SLOTS }, (_, b) => {
    const x = X0 + b * W;
    const k = TABLE.indexOf(b);
    const free = FREE.includes(b);
    const body = k >= 0 ? filled(x, LOW, k) : `<rect class="${free ? "bt-free" : "bt-other"}" x="${x}" y="${LOW}" width="${W}" height="${H}"/><rect class="bt-edge" x="${x}" y="${LOW}" width="${W}" height="${H}"/>${free ? text(x + W / 2, LOW + 17, "free") : ""}`;
    return body + text(x + W / 2, LOW + H + 15, b);
  }).join("");
  const at = X1 + (PROMPT / BLOCK) * W;
  const label = `A request's prompt is tokens 0 to ${PROMPT - 1} and its answer so far tokens ${PROMPT} to ${LENGTH - 1}. Tokens 0 to 15 are in block 2, tokens 16 to 31 in block 5, and tokens 32 to 40 in block 0, which has room for 7 more. Block 6 is free; the others belong to other requests.`;
  return `<svg class="bt-svg" viewBox="0 0 ${2 * X0 + SLOTS * W} ${LOW + H + 40}" role="img" aria-label="${label}">
${text(X0, 12, `One request of ${LENGTH} tokens. Block table: [${TABLE.join(", ")}]`, " bt-left")}
${text(at - 5, TOP - 7, `prompt, 0–${PROMPT - 1}`, " bt-right")}${text(at + 5, TOP - 7, `answer, ${PROMPT}–${LENGTH - 1}`, " bt-left")}${own}${wires}${slots}
${text(X0, LOW + H + 34, "Memory blocks. 1, 3, 4 and 7 belong to other requests.", " bt-left")}</svg>`;
}
