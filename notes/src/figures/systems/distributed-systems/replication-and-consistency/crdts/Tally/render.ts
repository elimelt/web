import { MOST, PHONES, START, other, play, total, type Phone, type World } from "./model.ts";

const dots = (p: Phone, n: number) => `<span class="bc-dots ${p.toLowerCase()}" role="img" aria-label="${n} recorded by ${p}">${"<i></i>".repeat(n)}</span>`;
const off = (n: number, right: number) => (n === right ? "" : n > right ? `${n - right} too many` : `${right - n} missing`);

export function bodyHtml(w: World): string {
  const heard = (p: Phone) => total(w.phone[p].per);
  const cell = (p: Phone, n: number, how = "") => {
    const wrong = off(n, heard(p));
    return `<td${wrong ? ' class="bc-wrong"' : ""}><b>${n}</b>${how ? ` <span class="bc-how">${how}</span>` : ""}${wrong ? ` <span class="bc-off">${wrong}</span>` : ""}</td>`;
  };
  const row = (name: string, f: (p: Phone) => string) => `<tr><th scope="row">${name}</th>${PHONES.map(f).join("")}</tr>`;
  return `<tr class="bc-birds"><th scope="row">birds recorded or received</th>${PHONES.map((p) => `<td>${dots("Iris", w.phone[p].per.Iris)} ${dots("Omar", w.phone[p].per.Omar)}</td>`).join("")}</tr>
  ${row("add the two counts", (p) => cell(p, w.phone[p].sum))}
  ${row("keep the larger", (p) => cell(p, w.phone[p].max))}
  ${row("keep the larger for each phone", (p) => cell(p, heard(p), `${w.phone[p].per.Iris} + ${w.phone[p].per.Omar}`))}`;
}

export function copiesHtml(w: World): string {
  const first = Math.max(0, w.sent.length - 5);
  return w.sent.slice(first).map((m, i) => `<button type="button" class="bc-copy" data-deliver="${first + i}" disabled aria-label="Deliver ${m.from}’s copy with ${total(m.copy.per)} birds to ${other(m.from)}, ${m.arrived ? `arrived ${m.arrived === 1 ? "once" : `${m.arrived} times`}` : "not delivered yet"}">
    <span>${m.from} to ${other(m.from)}</span> ${dots("Iris", m.copy.per.Iris)} ${dots("Omar", m.copy.per.Omar)} <span class="bc-times">${m.arrived ? `arrived${m.arrived > 1 ? ` ${m.arrived}×` : ""}` : "in transit"}</span></button>`).join("");
}
export const full = (w: World, p: Phone) => w.birds[p] >= MOST;

export function render(): string {
  const w = play(START);
  const head = (p: Phone) => `<th scope="col"><span class="${p.toLowerCase()}-name">${p}’s phone</span>
    <span class="bc-acts"><button type="button" data-saw="${p}" disabled>add a bird</button> <button type="button" data-send="${p}" disabled>send a copy</button></span></th>`;
  return `<table><thead><tr><td></td>${PHONES.map(head).join("")}</tr></thead><tbody data-part="body" aria-live="polite">${bodyHtml(w)}</tbody></table>
  <p class="bc-label">Copies sent. Press one to deliver it, or to deliver it again. <button type="button" class="bc-over" data-part="over" disabled>reset to zero</button></p>
  <div class="bc-copies" data-part="copies">${copiesHtml(w)}</div>`;
}
