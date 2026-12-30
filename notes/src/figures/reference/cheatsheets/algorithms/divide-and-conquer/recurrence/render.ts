import { esc } from "#lib/format.ts";
import { OPENING, ROWS, solve, type Answer, type Growth } from "./model.ts";
import { ReadError } from "./parse.ts";

const SMALL = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const three = (x: number): string => String(Number(x.toFixed(3)));
const whole = (x: number): boolean => Math.abs(x - Math.round(x)) < 1e-9;

/** A number as a fraction where that is short, else to three places. */
export function fraction(x: number): string {
  for (let q = 1; q <= 1000; q++) if (Math.abs(x * q - Math.round(x * q)) < 1e-9 * q) return q === 1 ? String(Math.round(x)) : `${Math.round(x * q)}/${q}`;
  return three(x);
}

const raised = (word: string, e: number, sup: (s: string) => string): string => (e === 1 ? word : `${word}${sup(three(e))}`);

function growth(g: Growth, sup: (s: string) => string): string {
  const parts: string[] = [];
  if (g.base !== 1) parts.push(`${three(g.base)}${sup("n")}`);
  if (g.k) parts.push(g.k === 0.5 ? "√n" : raised("n", g.k, sup));
  const over: string[] = [];
  if (g.j) (g.j > 0 ? parts : over).push(`${raised("log", Math.abs(g.j), sup)} n`);
  if (g.l) parts.push("log log n");
  const top = parts.join(" ") || "1";
  return over.length ? `${top} / ${over[0]}` : top;
}
const plainSup = (s: string): string => (s === "n" ? "ⁿ" : /^\d$/.test(s) ? SMALL[Number(s)] : `^${s}`);
export const growthText = (g: Growth): string => growth(g, plainSup);
export const growthHtml = (g: Growth): string => growth(g, (s) => `<sup>${s}</sup>`);

export const resultHtml = (a: Answer): string => `T(n) = ${a.upper ? "O" : "Θ"}(${growthHtml(a.growth)})`;

/** Σ aᵢ cᵢ^k written out, then its value. */
export function shareText(a: Answer): string {
  const { k } = a.r;
  const terms = a.r.calls.map(({ a: n, call }) => {
    const c = call.kind === "share" ? fraction(call.c) : "";
    if (!k) return fraction(n);
    const piece = k === 1 ? c : `(${c})${plainSup(three(k))}`;
    return n === 1 ? piece : `${fraction(n)} × ${piece}`;
  });
  const value = fraction(a.share!);
  const sum = terms.join(" + ");
  return sum === value ? value : `${sum} = ${value}`;
}

export function whyHtml(a: Answer): string {
  const why = reason(a);
  if (a.r.upper === "all") return `${why} The recurrence is an upper bound, so the answer is O.`;
  if (a.r.upper !== "work") return why;
  return `${why} ${a.upper ? "The work is only known to be at most this, so the answer is O." : "The leaves alone cost that much, so the answer is still Θ."}`;
}

function reason(a: Answer): string {
  const { growth: g, r } = a;
  if (a.verdict === "root") {
    if (r.k > 0) return "The next call works on √n, which is so much smaller than n that the top level dominates.";
    return "Calls on √n have no fixed ratio. Write m = log n: √n has half the logarithm, so this is a recurrence on m/2.";
  }
  if (a.verdict === "slow") {
    const calls = r.calls.reduce((s, c) => s + c.a, 0);
    if (g.base !== 1) return `The pieces are smaller by a constant only, so the calls multiply on every one of about n levels.`;
    if (calls < 1 - 1e-9) return "Each level costs less than the one above, so the top level dominates.";
    return "One call, smaller by a constant only: about n levels, whose work adds up.";
  }
  const lead = `Ratio ${shareText(a)}.`;
  if (a.verdict === "top") return `${lead} Under 1, so each level costs less than the one above, and the top level dominates.`;
  if (a.verdict === "equal") {
    if (!r.j) return `${lead} Every level costs the same, and there are about log n of them.`;
    if (g.l) return `${lead} The log in the denominator turns the sum over the levels into 1 + 1/2 + 1/3 + …, which grows like log log n.`;
    if (r.j < -1) return `${lead} With this power of log n in the denominator, the costs of the levels add up to a constant times the leaves’.`;
    return `${lead} Every level costs about the same, so the levels add one more log.`;
  }
  const [only] = r.calls;
  const lone = r.calls.length === 1 && only.call.kind === "share" ? 1 / only.call.c : 0;
  const lead2 = `${lead} Over 1, so each level costs more than the one above, and the leaves dominate.`;
  if (lone && whole(lone)) return `${lead2} There are n<sup>log<sub>${Math.round(lone)}</sub> ${fraction(only.a)}</sup> of them, and log<sub>${Math.round(lone)}</sub> ${fraction(only.a)} is ${three(g.k)}.`;
  const p = r.calls.map(({ a: n, call }) => `${n === 1 ? "" : `${fraction(n)} × `}(${call.kind === "share" ? fraction(call.c) : ""})<sup>p</sup>`).join(" + ");
  return `${lead2} The exponent is the p with ${p} = 1.`;
}

/** What to say about a line that can't be solved. */
export function messageFor(source: string): string {
  try {
    solve(source);
    return "";
  } catch (e) {
    if (e instanceof ReadError) return `Not solved: ${esc(e.message)}.`;
    if (e instanceof Error && e.message === "mix") return "Not solved: calls of different kinds, such as n/2 beside n − 1, are not supported.";
    return "Not solved: the brackets are nested too deeply.";
  }
}

const HEADS = {
  top: ["Under 1", "a &lt; b<sup>k</sup>", "the top level dominates", "n<sup>k</sup>"],
  equal: ["Exactly 1", "a = b<sup>k</sup>", "all levels cost the same", "n<sup>k</sup> log n"],
  leaves: ["Over 1", "a &gt; b<sup>k</sup>", "the leaves dominate", "n<sup>log<sub>b</sub> a</sup>"],
  slow: ["No fixed ratio", "", "the pieces don’t shrink by a fixed factor", ""],
} as const;

export function render(): string {
  const opening = solve(OPENING);
  const body = (Object.keys(ROWS) as (keyof typeof ROWS)[])
    .map((key) => {
      const [share, old, why, theta] = HEADS[key];
      const rows = ROWS[key]
        .map(([text, seen]) => {
          const a = solve(text);
          return `<tr role="row"><td role="cell"><button type="button" value="${esc(text)}" aria-pressed="${text === OPENING}" disabled>${esc(text)}</button></td><td role="cell" class="rc-share">${a.share === undefined ? "" : fraction(a.share)}</td><td role="cell" class="rc-theta">${growthHtml(a.growth)}</td><td role="cell" class="rc-seen">${esc(seen)}</td></tr>`;
        })
        .join("");
      const head = `<tr role="row" class="rc-head"><th role="rowheader" scope="rowgroup" colspan="2"><b>${share}</b>${old ? ` <span>${old}</span>` : ""}</th><th role="cell" class="rc-theta">${theta}</th><th role="cell" class="rc-seen">${why}</th></tr>`;
      return `<tbody role="rowgroup">${head}${rows}</tbody>`;
    })
    .join("");
  // The roles are spelled out because the phone layout changes display, which drops them in some browsers.
  return `<label class="rc-line"><span>T(n) =</span><input type="text" name="line" value="${esc(OPENING)}" aria-label="A recurrence, such as 2T(n/2) + n log n" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" maxlength="80" disabled></label>
<div class="rc-out" data-part="out" aria-live="polite">${outHtml(opening)}</div>
<table role="table"><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Recurrence</th><th role="columnheader" scope="col" class="rc-share">Ratio</th><th role="columnheader" scope="col" class="rc-theta">Grows like</th><th role="columnheader" scope="col" class="rc-seen">Seen in</th></tr></thead>${body}</table>`;
}

export const outHtml = (a: Answer): string => `<p class="rc-result">${resultHtml(a)}</p><p class="rc-why">${whyHtml(a)}</p>`;
