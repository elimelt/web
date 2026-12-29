// Six things to do to the same eight singular values, drawn, with what each one gives.

export const SAMPLE = [2, 1.6, 1.25, 0.95, 0.7, 0.45, 0.2, 0.06];
const LAMBDA = 0.45;
const KEEP = 4;

export interface Lever { rule: string; to: (s: number, i: number) => number; gives: string }
/** `gives` is Markdown-free HTML; addresses are checked by the note's own links. */
export const LEVERS: Lever[] = [
  { rule: "leave them", to: (s) => s, gives: "A itself" },
  { rule: "1/σ, and 0 stays 0", to: (s) => 1 / s, gives: "The pseudoinverse." },
  { rule: "1/σ, small ones to 0", to: (s, i) => (i < KEEP ? 1 / s : 0), gives: "The cut above, for data with errors." },
  { rule: "σ/(σ² + λ²)", to: (s) => s / (s * s + LAMBDA * LAMBDA), gives: "Ridge regression: the same cut with a soft edge." },
  { rule: "keep the first k", to: (s, i) => (i < KEEP ? s : 0), gives: "The nearest matrix of rank k." },
  { rule: "divide all by σ₁", to: (s) => s / SAMPLE[0], gives: "Spectral normalization: no input comes out longer than it went in." },
  { rule: "all to 1", to: () => 1, gives: "The nearest matrix with perpendicular unit columns (rows, if it is wide)." },
];

const W = 120;
const H = 56;
const TOP = 2.4;

export function bars({ to }: Lever): string {
  return SAMPLE.map((s, i) => {
    const v = to(s, i);
    const h = (Math.min(v, TOP) / TOP) * H;
    const x = i * 15;
    const over = v > TOP ? `<path d="M${x + 1} 5l9 -5"/>` : "";
    return `<rect class="sl-was" x="${x}" y="${(H - (s / TOP) * H).toFixed(1)}" width="11" height="${((s / TOP) * H).toFixed(1)}"/><rect x="${x}" y="${(H - h).toFixed(1)}" width="11" height="${h.toFixed(1)}"/>${over}`;
  }).join("");
}

export function render(): string {
  return LEVERS.slice(1)
    .map((l) => `<div role="listitem"><div><svg viewBox="0 -2 ${W} ${H + 3}" aria-hidden="true">${bars(l)}<line x1="0" x2="${W - 4}" y1="${H}" y2="${H}"/></svg></div><p><b>${l.rule}</b> ${l.gives}</p></div>`)
    .join("\n");
}
