// One random number decides a 0/1 variable and a Poisson variable with the same mean p, here 0.5.

export const P = 0.5;

export interface Piece {
  from: number;
  to: number;
  value: string;
}

/** The two ways to cut the stretch from 0 to 1. The cuts line up as far as the two laws allow. */
export function pieces(p: number): { coin: Piece[]; poisson: Piece[]; differ: number } {
  const none = Math.exp(-p);
  const one = p * none;
  return {
    coin: [{ from: 0, to: 1 - p, value: "0" }, { from: 1 - p, to: 1, value: "1" }],
    poisson: [
      { from: 0, to: 1 - p, value: "0" },
      { from: 1 - p, to: 1 - p + one, value: "1" },
      { from: 1 - p + one, to: one + none, value: "0" },
      { from: one + none, to: 1, value: "2+" },
    ],
    differ: p - one,
  };
}

export function render(): string {
  const { coin, poisson, differ } = pieces(P);
  const pct = (x: number) => `${(x * 100).toFixed(2)}%`;
  const row = (name: string, cut: Piece[]) =>
    `<div class="pc-row"><span class="pc-name">${name}</span><div class="pc-bar">${cut.map((c) => `<span class="pc-v${c.value[0]}" style="left:${pct(c.from)};width:${pct(c.to - c.from)}">${c.value}</span>`).join("")}</div></div>`;
  return `<div class="pc-stage">${row("<i>X</i>, 0 or 1", coin)}${row("<i>Y</i>, Poisson", poisson)}
<div class="pc-row pc-under"><span class="pc-name"><i>U</i></span><div class="pc-scale"><span style="left:0">0</span><span style="left:${pct(1 - P)}">1 − <i>p</i></span><i class="pc-differ" style="left:${pct(1 - differ)};width:${pct(differ)}"></i><span class="pc-end">differ</span></div></div></div>
<p class="pc-note">Cut for <i>p</i> = ${P}. The length of each piece is its chance.</p>`;
}
