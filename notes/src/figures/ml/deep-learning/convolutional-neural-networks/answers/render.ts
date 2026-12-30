// Markup for the answers by place: one small table per network, a cell for
// every place where the digit fits into the frame, holding the answer there.

import data from "./answers.json" with { type: "json" };

export const START = 9;
export const NETS = [
  { id: "flat", name: "The network above", more: "as it was trained" },
  { id: "refit", name: "Only its last layer trained again", more: "on moved digits, same convolutions" },
] as const;

export function right(digit: number, net: (typeof NETS)[number]["id"]): [number, number] {
  const cells = data[digit].answers[net];
  return [[...cells].filter((c) => c === String(digit)).length, cells.length];
}

/** How far the digits were moved when the last layer was trained again. */
export const RANGE = 4;

/** The places within RANGE of the usual one, as rows and columns of the table, ends included. */
export function near(digit: number): { top: number; bottom: number; left: number; right: number } {
  const [up, down, left, far] = data[digit].room;
  const from = (n: number) => Math.max(0, n - RANGE);
  return { top: from(up), bottom: up + Math.min(RANGE, down), left: from(left), right: left + Math.min(RANGE, far) };
}

export function rightNear(digit: number, net: (typeof NETS)[number]["id"]): [number, number] {
  const { room, answers } = data[digit];
  const wide = room[2] + room[3] + 1;
  const box = near(digit);
  const cells = [...answers[net]].filter((_, i) => {
    const [y, x] = [Math.floor(i / wide), i % wide];
    return y >= box.top && y <= box.bottom && x >= box.left && x <= box.right;
  });
  return [cells.filter((c) => c === String(digit)).length, cells.length];
}

export function panels(digit: number): string {
  const { room, answers } = data[digit];
  const [up, down, left, far] = room;
  const wide = left + far + 1;
  const high = up + down + 1;
  const box = near(digit);
  const share = (n: number, of: number) => `${((100 * n) / of).toFixed(2)}%`;
  const dashes = `<i class="ca-near" style="top:${share(box.top, high)};bottom:${share(high - 1 - box.bottom, high)};left:${share(box.left, wide)};right:${share(wide - 1 - box.right, wide)}"></i>`;
  return NETS.map(({ id, name, more }) => {
    const cells = [...answers[id]]
      .map((a, i) => {
        const home = i === up * wide + left;
        const kind = [a === String(digit) ? "" : "ca-wrong", home ? "ca-home" : ""].filter(Boolean).join(" ");
        return `<span${kind ? ` class="${kind}"` : ""}>${a}</span>`;
      })
      .join("");
    const [n, of] = right(digit, id);
    const [m, among] = rightNear(digit, id);
    return `<div><p class="ca-name">${name}<small>${more}</small></p><div class="ca-frame" style="--n:${wide}"><div class="ca-grid" role="img" aria-label="The ${digit} is read as a ${digit} at ${n} of ${of} places">${cells}</div>${dashes}</div><p class="ca-say">right at ${n} of ${of} places, ${m} of ${among} inside the dashes</p></div>`;
  }).join("");
}

export function render(): string {
  const pick = data.map((_, d) => `<button type="button" name="digit" value="${d}" aria-pressed="${d === START}" disabled>${d}</button>`).join("");
  return `<div class="ca-pick"><span>A test digit, and what each network calls it at every place in the frame:</span> <span>${pick}</span></div>
<div class="ca-panels" data-part="panels">${panels(START)}</div>
<p class="ca-key"><span><i class="ca-k-home"></i> its usual place</span> <span><i class="ca-k-near"></i> up to 4 pixels from there</span> <span><b class="ca-k-wrong">4</b> a wrong answer</span></p>`;
}
