import { N, NODES, run, type Up } from "./model.ts";

const list = (names: string[]): string => names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** What each node did at the two moments, and which pairs of answers miss. */
export function parts(up: Up): { write: string[]; read: string[]; pairs: string; score: string } {
  const o = run(up);
  const write = NODES.map((_, i) => (!up.write[i] ? "down" : !o.has.includes(i) ? "" : o.hintFor[i] === null ? "stores it" : `stores it for ${NODES[o.hintFor[i]!]}`));
  const read = NODES.map((_, i) => {
    if (!up.read[i]) return "down";
    if (o.asked.includes(i)) return o.has.includes(i) ? "has it" : i < N ? "older" : "nothing";
    return o.hintFor[i] === null ? "" : `keeps it for ${NODES[o.hintFor[i]!]}`;
  });
  // A write that was refused can't be missed, so there is nothing to list.
  const refused = o.has.length < 2;
  const pairs = (refused ? [] : o.pairs)
    .map(({ pair, finds }) => `<li class="${finds ? "mw-finds" : "mw-misses"}"><b>${NODES[pair[0]]}, ${NODES[pair[1]]}</b> ${finds ? "finds it" : "misses it"}</li>`)
    .join("");
  const missed = o.pairs.filter((p) => !p.finds).length;
  const score =
    !o.has.length ? "No node was up, so the write is refused."
    : refused ? `Only ${NODES[o.has[0]]} took the write, so the customer is told that it failed. ${NODES[o.has[0]]} may keep it all the same.`
    : o.asked.length < 2 ? "Fewer than two nodes can answer, so even this read is refused."
    : missed === 0 ? `Whichever two of ${list(o.asked.map((i) => NODES[i]))} answer first, the read finds the write.`
    : missed === o.pairs.length ? "Every answer misses a write that was acknowledged."
    : `If ${o.pairs.filter((p) => !p.finds).map((p) => `${NODES[p.pair[0]]} and ${NODES[p.pair[1]]}`).join(" or ")} answer first, the read misses a write that was acknowledged.`;
  return { write, read, pairs, score };
}

export function render(up: Up): string {
  const p = parts(up);
  const row = (id: "write" | "read", name: string) => `<div class="mw-row" role="group" aria-label="${name}">
    ${NODES.map((n, i) => `<button type="button" disabled data-when="${id}" data-node="${i}" aria-pressed="${up[id][i]}" class="${cls(p[id][i])}"><b>${n}</b><small>${p[id][i]}</small></button>`).join("")}
  </div>`;
  return `<div class="mw-homes" aria-hidden="true"><span>the key’s three nodes</span><span>next in line</span></div>
  <p class="mw-when">The write goes to the first three that are up, and is done once two of them have it.</p>
  ${row("write", "Nodes up when the write arrives")}
  <p class="mw-when">Then a read asks the first three that are up, and takes the first two answers.</p>
  ${row("read", "Nodes up when the read arrives")}
  <ul data-part="pairs">${p.pairs}</ul>
  <p class="mw-score" data-part="score" aria-live="polite">${p.score}</p>`;
}

export const cls = (said: string): string => (said === "down" ? "mw-down" : said.startsWith("stores") || said === "has it" || said.startsWith("keeps") ? "mw-has" : said === "nothing" || said === "older" ? "mw-empty" : "");
