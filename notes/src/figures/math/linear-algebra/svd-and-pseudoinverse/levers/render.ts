// Six things to do to the same eight singular values, drawn, with what each one gives.

export const SAMPLE = [2, 1.6, 1.25, 0.95, 0.7, 0.45, 0.2, 0.06];
const LAMBDA = 0.45;
const KEEP = 4;

export interface Lever { rule: string; to: (s: number, i: number) => number; gives: string }
export const UNDO: Lever[] = [
  { rule: "1/σ", to: (s) => 1 / s, gives: "The pseudoinverse. A&nbsp;0 stays&nbsp;0." },
  { rule: "1/σ, then 0", to: (s, i) => (i < KEEP ? 1 / s : 0), gives: "The truncated SVD, the cut above." },
  { rule: "σ/(σ² + λ²)", to: (s) => s / (s * s + LAMBDA * LAMBDA), gives: "Ridge regression, a cut with a soft edge." },
];
export const CHANGE: Lever[] = [
  { rule: "σ, then 0", to: (s, i) => (i < KEEP ? s : 0), gives: "The nearest matrix of rank k." },
  { rule: "σ/σ₁", to: (s) => s / SAMPLE[0], gives: 'No input comes out longer than it went in: <a href="https://arxiv.org/abs/1802.05957">spectral normalization</a>.' },
  { rule: "1", to: () => 1, gives: 'The <a href="https://doi.org/10.1137/0907079">nearest matrix</a> whose columns (or rows, if it is wide) are perpendicular unit vectors.' },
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

const chart = (l: Lever): string =>
  `<div role="listitem"><svg viewBox="0 -2 ${W - 4} ${H + 3}" aria-hidden="true">${bars(l)}<line x1="0" x2="${W - 4}" y1="${H}" y2="${H}"/></svg><p><b>${l.rule}</b> ${l.gives}</p></div>`;
const group = (title: string, levers: Lever[]): string =>
  `<div><p class="sl-title" aria-hidden="true">${title}</p><div role="list" aria-label="${title}">${levers.map(chart).join("\n")}</div></div>`;

export const render = (): string =>
  `${group("To undo A, σ becomes", UNDO)}${group("To change A, σ becomes", CHANGE)}<p class="sl-key"><span></span> eight singular values of A <span></span> what replaces them (cut off at the top if too tall)</p>`;
