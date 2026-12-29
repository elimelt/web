// Markup for the answers by place: one small table per network, a cell for
// every place where the digit fits into the frame, holding the answer there.

import data from "./answers.json" with { type: "json" };

export const START = 9;
export const NETS = [
  { id: "flat", name: "The network above", more: "a weight for each position" },
  { id: "refit", name: "Only its last layer trained again", more: "on moved digits" },
  { id: "average", name: "The average of each map", more: "trained on digits in the middle" },
] as const;

export function right(digit: number, net: (typeof NETS)[number]["id"]): [number, number] {
  const cells = data[digit].answers[net];
  return [[...cells].filter((c) => c === String(digit)).length, cells.length];
}

export function panels(digit: number): string {
  const { room, answers } = data[digit];
  const [up, , left, far] = room;
  const wide = left + far + 1;
  return NETS.map(({ id, name, more }) => {
    const cells = [...answers[id]]
      .map((a, i) => {
        const home = i === up * wide + left;
        const kind = [a === String(digit) ? "" : "ca-wrong", home ? "ca-home" : ""].filter(Boolean).join(" ");
        return `<span${kind ? ` class="${kind}"` : ""}>${a}</span>`;
      })
      .join("");
    const [n, of] = right(digit, id);
    return `<div><p class="ca-name">${name}<small>${more}</small></p><div class="ca-grid" style="--n:${wide}" role="img" aria-label="The ${digit} is read as a ${digit} at ${n} of ${of} places">${cells}</div><p class="ca-say">right at ${n} of ${of} places</p></div>`;
  }).join("");
}

export function render(): string {
  const pick = data.map((_, d) => `<button type="button" name="digit" value="${d}" aria-pressed="${d === START}" disabled>${d}</button>`).join("");
  return `<div class="ca-pick"><span>A test digit, and what each network calls it at every place in the frame:</span> <span>${pick}</span></div>
<div class="ca-panels" data-part="panels">${panels(START)}</div>`;
}
