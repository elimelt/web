// The logs as a table: one row a server, one column an index, and the two
// things that can be done to each server beside it.

import { MAJORITY, WIDTH, allowed, winners } from "./model.ts";
import type { State } from "./model.ts";

export const name = (i: number) => `S${i + 1}`;

function list(words: string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

/** Why entries on a majority aren't committed: an earlier leader added them. */
function waiting(s: State): string {
  const own = s.servers[s.leader!];
  const n = s.stored.toSorted((a, b) => b - a)[MAJORITY - 1];
  if (s.rule !== "own" || n <= s.promised.length) return "";
  const old = Array.from({ length: n - s.promised.length }, (_, i) => String(s.promised.length + i + 1));
  const copies = s.stored.filter((x) => x >= n).length;
  return ` ${name(s.leader!)} now counts ${copies} copies of ${old.length > 1 ? "entries" : "entry"} ${list(old)}, but ${old.length > 1 ? "they aren’t" : "it isn’t"} from term ${own.term}, so ${old.length > 1 ? "they aren’t" : "it isn’t"} committed.`;
}

/** What the leader has committed, and how many copies its last entry has. */
function uncommitted(s: State): string {
  const n = s.servers[s.leader!].log.length;
  const done = s.promised.length;
  return ` ${done > 1 ? `Entries 1 to ${done} are` : `Entry ${done} is`} committed. Entry ${n} is on ${s.stored.filter((x) => x >= n).length} of 5 servers.`;
}

/** One sentence or two on what the last move did. */
export function sentence(s: State): string {
  const l = s.last;
  const leader = s.leader === null ? null : name(s.leader);
  switch (l.type) {
    case "start":
      return `${leader} leads term ${s.servers[s.leader!].term}.${uncommitted(s)}`;
    case "crash":
      return l.led ? `${name(l.server)} is down, so there is no leader. Any server that is up can ask for votes.` : `${name(l.server)} is down. What it stored is still on its disk.`;
    case "restart":
      return `${name(l.server)} is back with the log it had.`;
    case "deposed":
      return `${name(l.by)} has the higher term ${l.term}, so ${name(l.server)} steps down.`;
    case "write":
      return `${name(l.server)} adds entry ${l.index} and has the only copy.`;
    case "copy": {
      const did = [l.replaced ? `drops ${l.replaced === 1 ? "an entry" : `${l.replaced} entries`} that ${leader} doesn’t have` : "", l.gained ? `stores ${l.gained === 1 ? "one entry" : `${l.gained} entries`}` : ""].filter(Boolean);
      const said = did.length ? `${name(l.server)} ${did.join(" and ")}.` : `${name(l.server)} already has all of ${leader}’s log.`;
      return l.done.length ? `${said} ${l.done.length > 1 ? "Entries" : "Entry"} ${list(l.done.map(String))} ${l.done.length > 1 ? "are" : "is"} now committed.` : `${said}${waiting(s)}`;
    }
    case "elect": {
      const c = name(l.server);
      const mine = s.servers[l.server].log.at(-1)?.term ?? 0;
      const of = (v: string) => s.votes.flatMap((x, i) => (x === v ? [name(i)] : []));
      const why = [
        of("term").length ? `${list(of("term"))} ${of("term").length > 1 ? "vote no: their logs end" : "votes no: its log ends"} in a later term than ${mine}.` : "",
        of("length").length ? `${list(of("length"))} ${of("length").length > 1 ? "vote no: their logs are" : "votes no: its log is"} longer.` : "",
      ].filter(Boolean).join(" ");
      const lacks = s.promised.flatMap((t, i) => (s.servers[l.server].log[i]?.term === t ? [] : [i + 1]));
      if (l.won && lacks.length) return `${c} leads term ${l.term} without entry ${list(lacks.map(String))}, which was committed.`;
      return `${c} gets ${l.count} of 5 votes ${l.won ? `and leads term ${l.term}.` : `and needs ${MAJORITY}.`} ${why}`.trim();
    }
  }
}

const cells = (f: (i: number) => string) => Array.from({ length: WIDTH }, (_, i) => f(i) || '<i class="lg-gap"></i>').join("");

export function rowsHtml(s: State): string {
  const holds = (i: number, t: number) => s.promised[i] === t;
  const look = (i: number, t: number) => (!holds(i, t) ? "" : s.lost.includes(i + 1) ? " lg-lost" : " lg-done");
  const told = cells((i) => (s.promised[i] === undefined ? "" : `<i class="lg-cell${look(i, s.promised[i])}">${s.promised[i]}</i>`));
  const rows = s.servers.map((x, v) => {
    const vote = s.votes[v];
    const no = vote === "term" || vote === "length";
    const note = !x.up ? "down" : v === s.leader ? "leader" : vote === "yes" ? "votes yes" : no ? "votes no" : "";
    const boxes = cells((i) => {
      const e = x.log[i];
      return e ? `<i class="lg-cell${look(i, e.term)}${no && i === x.log.length - 1 ? " lg-why" : ""}">${e.term}</i>` : "";
    });
    const act = !x.up
      ? "<i></i>"
      : v === s.leader
        ? button("write", v, "Write", "Add an entry on the leader", allowed(s, { type: "write" }))
        : s.leader === null
          ? button("elect", v, "Elect", `${name(v)} asks for votes`, true)
          : button("copy", v, "Copy", `Copy the leader’s log to ${name(v)}`, allowed(s, { type: "copy", server: v }));
    const power = x.up ? button("crash", v, "Crash", `Crash ${name(v)}`, true) : button("restart", v, "Restart", `Restart ${name(v)}`, true);
    return `<div class="lg-row${x.up ? "" : " lg-down"}${v === s.leader ? " lg-leads" : ""}" role="group" aria-label="${name(v)}${note ? `, ${note}` : ""}, log ${x.log.map((e) => e.term).join(" ") || "empty"}"><b>${name(v)}<small${no ? ' class="lg-no"' : ""}>${note}</small></b>${boxes}${act}${power}</div>`;
  });
  return `<div class="lg-row lg-told"><span>committed</span>${told}</div>${rows.join("")}`;
}

function button(type: string, server: number, word: string, label: string, on: boolean): string {
  return `<button type="button" data-move="${type}" data-server="${server}" aria-label="${label}"${on ? "" : " data-off"} disabled>${word}</button>`;
}

export function canWinHtml(s: State): string {
  const w = winners(s);
  const holds = (i: number) => s.promised.every((t, k) => s.servers[i].log[k]?.term === t);
  return `If all five voted now, ${w.map((i) => (holds(i) ? name(i) : `<b class="lg-no">${name(i)}</b>`)).join(", ").replace(/, ([^,]*)$/, " or $1")} could win.`;
}

export function render(s: State, choice: boolean): string {
  const radio = (v: string, words: string) => `<label><input type="radio" name="rule" value="${v}"${s.rule === v ? " checked" : ""} disabled> ${words}</label>`;
  return `${choice ? `<fieldset class="lg-rule"><legend>A leader commits entries that are on three servers</legend><div>${radio("any", "from any term")}</div><div>${radio("own", "only from its own term, with all entries before them")}</div></fieldset>` : ""}
<div class="lg-row lg-head" aria-hidden="true"><span>entry</span>${cells((i) => `<i>${i + 1}</i>`)}</div><div data-part="rows">${rowsHtml(s)}</div>
<p class="lg-say" data-part="say" aria-live="polite">${sentence(s)}</p>
${choice ? `<p class="lg-win" data-part="win">${canWinHtml(s)}</p>` : ""}<p class="lg-back"><button type="button" data-part="undo" data-off disabled>Undo</button><button type="button" data-part="again" data-off disabled>Start over</button></p>`;
}

