import { HOME, NAMES, START, VOTERS, VOTES, play, second, type Arrivals, type Name, type Outcome } from "./model.ts";

const RANK = ["first", "second", "third"];
const list = (names: string[]) => names.join(" and ");

export function gridHtml(first: Arrivals, o: Outcome, live: boolean): string {
  return Array.from({ length: 9 }, (_, m) => {
    const home = NAMES.find((n) => HOME[n] === m);
    if (home) return `<span class="ar-cell ar-home of-${home.toLowerCase()}"><b>${home}</b></span>`;
    const i = VOTERS.indexOf(m);
    const [one, two] = [first[i], second(first, i)];
    const back = o.back.includes(m);
    const words = back ? `${one} came first, then gave the vote back to ${two}` : `${one} came first, then ${two}`;
    return `<button type="button" class="ar-cell of-${one.toLowerCase()}" value="${i}" aria-label="Voter ${m + 1}: ${words}. Press to swap them."${live ? "" : " disabled"}><b>${one}</b><i>${back ? `back, to ${two}` : `then ${two}`}</i></button>`;
  }).join("");
}

export function rowsHtml(o: Outcome): string {
  return NAMES.map((n) => {
    const s = o.stuck.find((x) => x.name === n);
    const votes = s?.votes ?? VOTES;
    const pips = Array.from({ length: VOTES }, (_, i) => `<i${i < votes ? ' class="on"' : ""}></i>`).join("");
    const text = s ? `${s.votes} of ${VOTES} votes, waits for ${list(s.on)}` : `writes ${RANK[o.wrote.indexOf(n)]}`;
    return `<li class="of-${n.toLowerCase()}"><b>${n}</b><span class="ar-pips" aria-hidden="true">${pips}</span><span>${text}</span></li>`;
  }).join("");
}

const count = (n: number) => `${n} ${n === 1 ? "vote" : "votes"}`;

export function endHtml(o: Outcome): string {
  if (o.wrote.length === 3) {
    const gave = o.gave.map((g) => `A voter that ${g.told} and ${g.name} both ask has told ${g.name} that it is behind, so ${g.name} gives ${count(g.votes)} back to ${list(g.to)}.`).join(" ");
    return `${gave} <span class="ar-good">All three write</span>, with ${o.messages} messages.`.trim();
  }
  const rest = o.stuck.map((s) => s.name) as Name[];
  const who = o.wrote.length ? `${list(rest)} are deadlocked.` : "Deadlock: no machine writes.";
  return `<span class="ar-bad">${who}</span> ${o.wrote.length ? "Each holds votes that the other needs" : "Each holds votes that another one needs"}.`;
}

export function render(back: boolean): string {
  const o = play(START, back);
  return `<div class="ar-grid" data-part="grid">${gridHtml(START, o, false)}</div>
<div class="ar-side"><ul data-part="rows">${rowsHtml(o)}</ul>
<p data-part="end" aria-live="polite">${endHtml(o)}</p></div>`;
}
