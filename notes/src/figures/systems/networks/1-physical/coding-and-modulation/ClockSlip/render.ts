// Markup: the bits to send, one line of wire per code with the receiver's
// looks on it, and the bits it read, each under the place it was read.

import { codeBits, run, type CodeId, type Result } from "./model.ts";

const NAME: Record<CodeId, [string, string]> = {
  nrz: ["NRZ", "1 is high, 0 is low"],
  nrzi: ["NRZI", "1 is a change, 0 is none"],
  manchester: ["Manchester", "1 rises, 0 falls"],
  "4b5b": ["4B/5B, sent as NRZI", "4 bits become 5"],
  scrambled: ["Scrambled, sent as NRZ", "XOR with a fixed sequence"],
};

/** What the small print above a wave is. */
const PRINT: Partial<Record<CodeId, string>> = { "4b5b": "the five-bit words", scrambled: "after the flips" };

const pc = (x: number): string => `${Math.round(x * 1000) / 10}%`;

export const clockText = (clock: number): string => (clock ? `${Math.abs(clock)}% ${clock > 0 ? "fast" : "slow"}` : "exact");

export function verdict(r: Result, sent: number): string {
  if (r.ok) return `all ${sent} bits right`;
  const what = r.twice.length ? "read twice" : "missed";
  const n = r.twice.length + r.never.length;
  const count = r.read.length === sent ? "" : `: ${r.read.length} bits for ${sent}`;
  return `${n} ${n === 1 ? "bit" : "bits"} ${what}${count}`;
}

export function row(code: CodeId, bits: number[], clock: number): string {
  const r = run(code, bits, clock / 100);
  const n = r.levels.length;
  const odd = new Set([...r.twice, ...r.never]);
  const cells = r.levels.map((level, i) => `<i class="${level ? "cs-high" : "cs-low"}${i && level !== r.levels[i - 1] ? " cs-edge" : ""}${odd.has(i) ? " cs-odd" : ""}"></i>`).join("");
  const twice = new Set(r.twice);
  const dots = r.looks.map((l) => `<s class="${l.level ? "cs-high" : "cs-low"}${twice.has(l.symbol) ? " cs-odd" : ""}" style="left:${pc(l.at / n)}"></s>`).join("");
  const under = codeBits(code, bits);
  const line = PRINT[code] ? `<div class="cs-print">${PRINT[code]}</div><div class="cs-line" style="--n:${n}">${under.map((b) => `<span>${b}</span>`).join("")}</div>` : "";
  const perBit = n / bits.length;
  const read = r.read.map(({ bit, at }) => {
    const was = bits[Math.min(bits.length - 1, Math.floor(at / perBit))];
    return `<span class="${bit === was ? "" : "cs-wrong"}" style="left:${pc(at / n)}">${bit ?? "?"}</span>`;
  }).join("");
  const [name, rule] = NAME[code];
  return `<div class="cs-row" data-code="${code}" data-ok="${r.ok}">
<div class="cs-head"><b>${name}</b> <span class="cs-rule">${rule}</span> <span class="cs-verdict">${verdict(r, bits.length)}</span></div>
${line}<div class="cs-wave" style="--n:${n}" role="img" aria-label="Longest stretch without an edge: ${r.flat[1]} of ${n} symbols">${cells}${dots}</div>
<div class="cs-read" aria-hidden="true">${read}</div>
</div>`;
}

export const rows = (codes: CodeId[], bits: number[], clock: number): string => codes.map((c) => row(c, bits, clock)).join("");

export function render(codes: CodeId[], bits: number[], clock: number): string {
  const cells = bits.map((b, i) => `<button type="button" disabled tabindex="${i ? -1 : 0}" data-i="${i}" aria-label="Bit ${i + 1}">${b}</button>`).join("");
  return `<div class="cs-top"><span>Bits to send</span></div>
<div class="cs-bits" style="--n:${bits.length}" data-part="bits">${cells}</div>
<div data-part="rows">${rows(codes, bits, clock)}</div>
<label class="cs-clock"><span>Receiver's clock</span><input type="range" name="clock" min="-12" max="12" step="1" value="${clock}" disabled><output data-part="clocktext">${clockText(clock)}</output></label>`;
}
