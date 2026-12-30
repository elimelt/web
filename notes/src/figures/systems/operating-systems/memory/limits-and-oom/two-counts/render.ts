// The group's charge as one bar that fills up to the limit, the OOM killer's count as three bars to compare,
// both on the same scale, and the kills as lines that put the figure at that moment.

import { KINDS, LIMIT, NAMES, POINT, run, type Case, type Kind, type Moment, type Outcome } from "./model.ts";

export const FIRST: Case = { kind: "shm", mb: [100, 40], adj: [0, 0, 0], group: false };
export const MB_MAX = [140, 100];

const ASKS: Record<Kind, string> = {
  own: "private memory",
  shm: "files in /dev/shm",
  map: "a mapped file in /dev/shm",
  disk: "pages of files on disk",
  pipe: "data in pipes",
};
const pct = (mb: number) => `${Math.max(0, Math.min(100, (100 * mb) / LIMIT)).toFixed(2)}%`;
const say = (mb: number) => (mb < 0 ? `−${Math.round(-mb)}` : mb < 1 ? "0.5" : String(Math.round(mb)));
const adjText = (a: number) => (a < 0 ? `−${-a}` : String(a));

export function charge(c: Case, m: Moment, last: boolean, end: Outcome["end"]): string {
  const bits = m.charged
    .map((mb, i) => {
      if (mb < 1) return "";
      const name = i < 2 ? NAMES[i] : c.kind === "own" ? "job" : c.kind === "pipe" ? "job’s pipes" : c.kind === "disk" ? "files read by job" : "job’s files";
      return `<span class="tc-bit tc-${NAMES[i]}${m.alive[i] ? "" : " tc-left"}" style="width:${pct(mb)}"><b>${mb > 24 ? name : ""}</b></span>`;
    })
    .join("");
  const sum = m.charged.reduce((a, b) => a + b, 0);
  const full = !last || (sum > LIMIT - 3 && end !== "job dead") || c.kind === "disk";
  return `<p class="tc-head">Charged to the group <span>${full ? LIMIT : Math.round(sum)} of ${LIMIT} MB</span></p><div class="tc-charge">${bits}</div>`;
}

export function bar(c: Case, m: Moment, i: number): string {
  if (!m.alive[i]) return `<span class="tc-note">already killed</span>`;
  const counted = m.counted[i];
  const score = m.score[i];
  const dies = m.dies.includes(i);
  if (score === null) return `<i class="tc-cut" style="width:${pct(counted)}"></i><span class="tc-note">exempt</span>`;
  const add = c.adj[i] * POINT;
  const solid = Math.max(0, Math.min(counted, score));
  const extra = add > 0 ? `<i class="tc-add" style="width:${pct(Math.min(add, LIMIT - counted))}"></i>` : add < 0 ? `<i class="tc-cut" style="width:${pct(counted - solid)}"></i>` : "";
  const sum = add === 0 ? "" : ` <small>= ${say(counted)} ${add < 0 ? "−" : "+"} ${Math.round(Math.abs(add))}</small>`;
  return `<i class="tc-own" style="width:${pct(solid)}"></i>${extra}<span class="tc-note"><b>${say(score)}</b>${sum}${dies ? ` <em>${m.dies[0] === i ? "killed" : "killed with it"}</em>` : ""}</span>`;
}

const list = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** One line for each kill and one for what is left. */
export function lines(c: Case, o: Outcome): string[] {
  const next = [...o.moments.slice(1), o.after];
  const out = o.moments.map((m, k) => {
    const back = Math.round(m.dies.reduce((s, i) => s + m.charged[i] - next[k].charged[i], 0));
    const names = m.dies.map((i) => NAMES[i]);
    const gone = m.dies.includes(2);
    const more = gone ? "" : ` job grows from ${m.got} to ${next[k].got} MB.`;
    return `<b>${list(names)}</b> ${names.length > 1 ? "are" : "is"} killed. ${back < 1 ? "No memory is" : `${back} MB are`} freed.${more}`;
  });
  const alive = NAMES.filter((_, i) => o.after.alive[i]);
  const left = Math.round(o.after.charged[2]);
  if (o.end === "through") out.push("No process is killed. For every new page of a file, the kernel drops an old one.");
  else if (o.end === "refused") out.push(`No remaining process may be killed. job’s next ${c.kind === "pipe" ? "pipe" : "write"} fails, and the group stays full.`);
  else if (o.end === "stuck") out.push("No remaining process may be killed. job hangs in its page fault, and the group stays full.");
  else {
    const who = alive.length ? `${alive.join(" and ")} ${alive.length > 1 ? "remain" : "remains"}` : "No process remains";
    out.push(left > 0 ? `${who}, and ${left} MB of job’s files are still charged.${alive.length ? " The group is full." : ""}` : `${who}.`);
  }
  return out;
}

export function log(c: Case, o: Outcome, at: number): string {
  return lines(c, o)
    .map((s, k) => `<li><button type="button" data-at="${k}" aria-pressed="${k === at}"${o.moments.length ? "" : " disabled"}>${s}</button></li>`)
    .join("");
}

export const momentOf = (o: Outcome, at: number): Moment => (at < o.moments.length ? o.moments[at] : o.after);

export function rows(c: Case, m: Moment): string[] {
  return NAMES.map((_, i) => bar(c, m, i));
}

export function render(c: Case = FIRST, at = 0): string {
  const o = run(c);
  const m = momentOf(o, at);
  const controls = (i: number) => {
    const size =
      i < 2
        ? `<label class="tc-size">holds <output data-part="mb-out-${i}">${c.mb[i]}</output> MB<input type="range" name="mb-${i}" min="10" max="${MB_MAX[i]}" step="10" value="${c.mb[i]}" aria-label="MB that ${NAMES[i]} holds" disabled></label>`
        : `<span class="tc-size">takes the rest</span>`;
    return `${size}<label class="tc-adj">oom_score_adj <output data-part="adj-out-${i}">${adjText(c.adj[i])}</output><input type="range" name="adj-${i}" min="-1000" max="1000" step="100" value="${c.adj[i]}" aria-label="oom_score_adj of ${NAMES[i]}" disabled></label>`;
  };
  return `<div class="tc-kinds" role="group" aria-label="What job allocates"><span>job allocates</span>${KINDS.map((k) => `<button type="button" data-kind="${k}" aria-pressed="${k === c.kind}" disabled>${ASKS[k]}</button>`).join("")}</div>
<div data-part="charge">${charge(c, m, at >= o.moments.length, o.end)}</div>
<p class="tc-head">Counted by the OOM killer <span>in MB, on the same scale</span></p>
<div class="tc-rows">${NAMES.map((name, i) => `<div class="tc-row tc-${name}" data-part="row-${i}"${m.alive[i] ? "" : " data-dead"}><div class="tc-set"><b>${name}</b>${controls(i)}</div><div class="tc-bar" data-part="bar-${i}">${bar(c, m, i)}</div></div>`).join("")}</div>
<label class="tc-group"><input type="checkbox" name="group"${c.group ? " checked" : ""} disabled> <code>memory.oom.group</code> is 1</label>
<ol class="tc-log" data-part="log" aria-live="polite">${log(c, o, at)}</ol>`;
}
export { adjText };
