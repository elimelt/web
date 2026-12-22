// Markup for the Coda modify-log shell. Every part is a pure function of the
// state (the commands typed and the server changes ticked), so the build
// renders the opening session in full and the client redraws the same parts.

import { esc } from "../../shared/format";
import { candidates, COMMANDS, MAX_COMMANDS, reintegrate, runSession, START, START_SERVER, type Session, type Verdict } from "./model";

export interface State {
  cmds: string[];
  ticked: Set<string>;
  /** The command whose records are highlighted, if any. */
  focus: number | null;
}

export const initialState = (): State => ({ cmds: [...START], ticked: new Set(START_SERVER), focus: null });

export interface Derived {
  session: Session;
  verdicts: Verdict[];
}

export function derive(state: State): Derived {
  const session = runSession(state.cmds);
  const cands = candidates(session.cml.recs);
  const events = cands.filter((c) => state.ticked.has(c.key)).map((c) => c.event);
  return { session, verdicts: reintegrate(session.cml.recs, events) };
}

const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;

export function history(state: State, d: Derived, live = false): string {
  const { session } = d;
  if (!session.cmds.length) return `<li class="coda-cml-shell-empty">No commands yet. Type one below.</li>`;
  return session.cmds
    .map((c, i) => {
      const recs = c.appended.map((s) => session.recs.find((r) => r.seq === s)!);
      const logged = recs.length ? `logs ${recs.map((r) => r.op).join(", ")}` : "logs nothing";
      const notes = [logged];
      if (c.cancels.length) notes.push(`cancels ${n(c.cancels.length, "earlier record")}`);
      if (c.absorbed) notes.push("never logged: created while disconnected");
      const cls = state.focus === i ? " coda-cml-shell-focus" : "";
      return (
        `<li class="coda-cml-shell-cmd${cls}" data-cmd="${i}"><button type="button" class="coda-cml-shell-pick" data-cmd="${i}"${live ? "" : " disabled"} aria-pressed="${state.focus === i}"` +
        ` aria-label="Command ${i + 1}: ${esc(c.text)}. ${esc(notes.join("; "))}. Highlight its records."><span class="coda-cml-shell-num">${i + 1}</span>` +
        `<code>${esc(c.text)}</code><span class="coda-cml-shell-note">${esc(notes.join("; "))}</span></button></li>`
      );
    })
    .join("");
}

export function log(state: State, d: Derived, live = false): string {
  const { session, verdicts } = d;
  if (!session.recs.length) return `<li class="coda-cml-shell-empty">The log is empty.</li>`;
  const bad = new Map(verdicts.map((v) => [v.seq, v]));
  const focus = state.focus;
  const victims = focus === null ? new Set<number>() : new Set(session.cmds[focus].cancels);
  return session.recs
    .map((r) => {
      const cls = ["coda-cml-shell-rec"];
      let fate: string;
      if (r.cancelledBy !== undefined) {
        cls.push("coda-cml-shell-gone");
        const by = r.cancelledBy;
        const side = r.overriddenBy !== undefined ? `; record ${r.overriddenBy + 1} now overrides it` : "";
        fate =
          by === r.cmd
            ? `cancelled within command ${by + 1}${side}`
            : `cancelled by <button type="button" class="coda-cml-shell-jump" data-cmd="${by}"${live ? "" : " disabled"} aria-label="Show command ${by + 1}, ${esc(session.cmds[by].text)}">${by + 1}</button>${side}`;
      } else if (bad.has(r.seq)) {
        const v = bad.get(r.seq)!;
        cls.push("coda-cml-shell-bad");
        fate = `<span class="coda-cml-shell-why">✗ ${esc(v.why)}</span><span class="coda-cml-shell-repair">repair: ${esc(v.repair)}</span>`;
      } else {
        cls.push("coda-cml-shell-ok");
        fate = "✓ validates";
      }
      if (focus !== null && r.cmd === focus) cls.push("coda-cml-shell-mine");
      if (victims.has(r.seq)) cls.push("coda-cml-shell-victim");
      return (
        `<li class="${cls.join(" ")}" data-seq="${r.seq}"><span class="coda-cml-shell-seq" title="record ${r.seq + 1}, from command ${r.cmd + 1}">${r.seq + 1}</span>` +
        `<span class="coda-cml-shell-body"><span class="coda-cml-shell-op">${r.op}</span> <span class="coda-cml-shell-label">${esc(r.label)}</span>` +
        `<span class="coda-cml-shell-fate">${fate}</span></span></li>`
      );
    })
    .join("");
}

export function tally(d: Derived): string {
  const { session } = d;
  const appended = session.recs.length;
  const gone = session.recs.filter((r) => r.cancelledBy !== undefined).length;
  const absorbed = session.cmds.reduce((a, c) => a + c.absorbed, 0);
  const ship = session.cml.recs.length;
  return (
    `<strong>${ship}</strong> of ${n(appended, "record")} ship; ${gone} cancelled` +
    (absorbed ? `, ${n(absorbed, "remove")} never logged` : "") +
    `. Without the optimizations: <strong>${session.unoptimized}</strong>.`
  );
}

export function cache(d: Derived): string {
  const ns = d.session.ns;
  const walk = (dir: number): string =>
    ns.entries
      .filter((e) => e.dir === dir)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((e) => (ns.kind.get(e.fid) === "d" ? `${esc(e.name)}/{${walk(e.fid)}}` : esc(e.name)))
      .join(", ");
  return `<span class="coda-cml-shell-key">cache</span> <code>${walk(0) || "empty"}</code>`;
}

export function server(state: State, d: Derived): string {
  return candidates(d.session.cml.recs)
    .map(
      (c) =>
        `<label class="coda-cml-shell-tick"><input type="checkbox" name="srv" value="${esc(c.key)}"${state.ticked.has(c.key) ? " checked" : ""} disabled> B ${esc(c.text)}</label>`,
    )
    .join("");
}

export function result(d: Derived): string {
  const { session, verdicts } = d;
  const ship = session.cml.recs.length;
  if (!ship) return `<strong>Nothing to reintegrate:</strong> every update made while disconnected cancelled out.`;
  if (!verdicts.length) {
    const stores = session.cml.recs.filter((r) => r.op === "store").length;
    return `<strong>Reintegration commits.</strong> The server replays ${n(ship, "record")} in one transaction and back-fetches the contents of ${n(stores, "stored file")} from A's cache.`;
  }
  const objects = new Set(verdicts.map((v) => session.cml.recs.find((r) => r.seq === v.seq)!.fid)).size;
  return (
    `<strong>Reintegration aborts</strong> at record ${verdicts[0].seq + 1}, the first conflict, so no record takes effect. ` +
    `Venus saves the log to a replay file; repair has to settle ${n(verdicts.length, "conflicting record")} on ${n(objects, "object")}.`
  );
}

export function status(state: State, d: Derived): string {
  if (d.session.error) return d.session.error.why;
  if (state.cmds.length >= MAX_COMMANDS) return `The session holds at most ${MAX_COMMANDS} commands; undo or clear to type more.`;
  return "";
}

export function render(): string {
  const state = initialState();
  const d = derive(state);
  return [
    `<figure class="coda-cml-shell">`,
    `<div class="coda-cml-shell-panes">`,
    `<section class="coda-cml-shell-term" aria-label="Client A's shell, disconnected">`,
    `<h4 class="coda-cml-shell-head">Client A, disconnected</h4>`,
    `<ol class="coda-cml-shell-history" data-part="history">${history(state, d)}</ol>`,
    `<form class="coda-cml-shell-prompt" data-part="prompt"><label><span class="coda-cml-shell-ps" aria-hidden="true">$</span>`,
    `<input name="cmd" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="write doc/notes.txt" aria-label="Command" disabled></label>`,
    `<button type="submit" name="run" disabled>Run</button></form>`,
    `<p class="coda-cml-shell-status" data-part="status" aria-live="polite">${esc(status(state, d))}</p>`,
    `<p class="coda-cml-shell-cache" data-part="cache">${cache(d)}</p>`,
    `<p class="coda-cml-shell-help">${COMMANDS.map((c) => `<code>${c}</code>`).join(" ")}; paths from the volume root.</p>`,
    `<div class="coda-cml-shell-actions"><button type="button" name="undo" disabled>Undo last</button><button type="button" name="clear" disabled>Clear</button><button type="button" name="example" disabled>Example</button></div>`,
    `</section>`,
    `<section class="coda-cml-shell-log" aria-label="Client modify log">`,
    `<h4 class="coda-cml-shell-head">Client modify log</h4>`,
    `<p class="coda-cml-shell-tally" data-part="tally">${tally(d)}</p>`,
    `<ol class="coda-cml-shell-records" data-part="log" aria-live="polite">${log(state, d)}</ol>`,
    `</section>`,
    `</div>`,
    `<fieldset class="coda-cml-shell-server"><legend>Reconnect. Meanwhile, at the server, client B:</legend><div class="coda-cml-shell-ticks" data-part="server">${server(state, d)}</div></fieldset>`,
    `<p class="coda-cml-shell-result" data-part="result">${result(d)}</p>`,
    `<figcaption>A simulation: each command is mapped to the operations Venus logs (<code>write</code> opens a file for writing and closes it, a store; <code>touch</code> sets an existing file's times), logged by a port of Venus's <code>vol_cml.cc</code>, and validated against the ticked server changes. Choosing a command, or the number after “cancelled by”, highlights its records and the records it cancelled.</figcaption>`,
    `</figure>`,
  ].join("");
}
