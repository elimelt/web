// A still drawing: one request's K,V in order, and the blocks that hold them.

export const BLOCK = 16;
/** The request drawn: a prompt of 32 tokens and 9 tokens of answer so far. */
export const PROMPT = 32;
export const LENGTH = 41;
export const TABLE = [2, 5, 0];
const FREE = [6];
const SLOTS = 8;

const W = 44;
const H = 26;
const TOP = 34;
const LOW = 118;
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

export function render(): string {
  const own = TABLE.map((_, k) => {
    const last = Math.min(LENGTH, (k + 1) * BLOCK) - 1;
    return `${filled(X1 + k * W, TOP, k)}<text x="${f(X1 + (k + 0.5) * W)}" y="${TOP - 7}">${k * BLOCK}–${last}</text>`;
  }).join("");
  const wires = TABLE.map((b, k) => {
    const a = X1 + (k + 0.5) * W;
    const z = X0 + (b + 0.5) * W;
    return `<path class="bt-wire" d="M${f(a)} ${TOP + H}C${f(a)} ${TOP + H + 30} ${f(z)} ${LOW - 30} ${f(z)} ${LOW}"/>`;
  }).join("");
  const slots = Array.from({ length: SLOTS }, (_, b) => {
    const x = X0 + b * W;
    const k = TABLE.indexOf(b);
    const body = k >= 0 ? filled(x, LOW, k) : `<rect class="${FREE.includes(b) ? "bt-free" : "bt-other"}" x="${x}" y="${LOW}" width="${W}" height="${H}"/><rect class="bt-edge" x="${x}" y="${LOW}" width="${W}" height="${H}"/>${FREE.includes(b) ? `<text x="${x + W / 2}" y="${LOW + 17}">free</text>` : ""}`;
    return `${body}<text x="${x + W / 2}" y="${LOW + H + 15}">${b}</text>`;
  }).join("");
  const label = "Tokens 0 to 15 of a request are in block 2, tokens 16 to 31 in block 5, and tokens 32 to 40 in block 0, which has room for 7 more. Block 6 is free; the others belong to other requests.";
  return `<svg viewBox="0 0 ${2 * X0 + SLOTS * W} ${LOW + H + 34}" role="img" aria-label="${label}">
<text class="bt-name" x="${X0}" y="12">One request, tokens 0 to ${LENGTH - 1}. Its table is [${TABLE.join(", ")}].</text>${own}${wires}${slots}
<text class="bt-name" x="${X0}" y="${LOW + H + 31}">Blocks of memory. Grey ones hold other requests.</text></svg>`;
}
