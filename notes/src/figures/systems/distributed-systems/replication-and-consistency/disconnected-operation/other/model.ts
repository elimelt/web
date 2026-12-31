// The log of the nine commands meets a server that another laptop changed.
// Coda's side is a model: the log cancelled by the rules of today's client, replayed
// with the checks of Kistler and Satyanarayanan (1992), section 4.5.2. Git's side was recorded by git_session.py.

import recorded from "../../../../../../../content/systems/distributed-systems/replication-and-consistency/disconnected-operation-experiments/git-session.json" with { type: "json" };
import type { Rec } from "../log/cml.ts";
import { CACHED, left, play, TRIP } from "../log/shell.ts";

export type Change = { store?: string; create?: string };
export const CHANGES: { key: keyof typeof recorded.cases; text: string; change: Change[] }[] = [
  { key: "todo", text: "saves `todo.txt`", change: [{ store: "todo.txt" }] },
  { key: "ideas", text: "creates `ideas.txt`", change: [{ create: "ideas.txt" }] },
  { key: "scratch", text: "creates `tmp/scratch`", change: [{ create: "tmp" }, { create: "tmp/scratch" }] },
  { key: "draft", text: "creates `draft.txt`", change: [{ create: "draft.txt" }] },
  { key: "same", text: "makes the same edit to `notes.txt`", change: [{ store: "notes.txt" }] },
  { key: "far", text: "edits another line of `notes.txt`", change: [{ store: "notes.txt" }] },
  { key: "near", text: "edits the same line of `notes.txt`", change: [{ store: "notes.txt" }] },
  { key: "plan", text: "creates `plan.txt`", change: [{ create: "plan.txt" }] },
  { key: "old", text: "saves `old.txt`", change: [{ store: "old.txt" }] },
];

export interface Step {
  op: string;
  what: string;
  /** undefined: the replay had already stopped. */
  ok?: boolean;
  why?: string;
}

/** Replays records on the server until one fails its check. */
export function replay(recs: Rec[], change: Change[]): { ok: boolean; why?: string }[] {
  const server = new Map<string, { fid: number; version: number }>(CACHED.map((n) => [`${n.dir}/${n.name}`, { fid: n.fid, version: 1 }]));
  let theirs = 1000;
  for (const c of change) {
    if (c.store) server.get(`0/${c.store}`)!.version++;
    else {
      const parts = c.create!.split("/");
      const name = parts.pop()!;
      server.set(`${parts.length ? server.get(`0/${parts[0]}`)!.fid : 0}/${name}`, { fid: theirs++, version: 1 });
    }
  }
  const of = (fid: number) => [...server.entries()].find(([, v]) => v.fid === fid);
  // Versions this log itself has made: a record may build on an earlier one.
  const known = new Map<number, number>(CACHED.map((n) => [n.fid, 1]));
  const out: { ok: boolean; why?: string }[] = [];
  const stop = (why: string) => (out.push({ ok: false, why }), out);
  for (const r of recs) {
    const there = of(r.fid);
    switch (r.op) {
      case "create":
      case "mkdir":
      case "link":
      case "symlink":
        if (server.has(`${r.pfid}/${r.name}`)) return stop("the name is taken");
        server.set(`${r.pfid}/${r.name}`, { fid: r.fid, version: there?.[1].version ?? 0 });
        if (!there) known.set(r.fid, 0);
        break;
      case "rename":
        if (!there) return stop("the file is gone");
        if (server.has(`${r.tpfid}/${r.tname}`)) return stop("the name is taken");
        server.delete(`${r.spfid}/${r.sname}`);
        server.set(`${r.tpfid}/${r.tname}`, there[1]);
        break;
      default:
        if (!there) return stop("the file is gone");
        if (there[1].version !== known.get(r.fid)) return stop("the file has changed");
        if (r.op === "remove" || r.op === "rmdir") server.delete(there[0]);
        else known.set(r.fid, ++there[1].version);
    }
    out.push({ ok: true });
  }
  return out;
}

const trip = play(TRIP);

export function coda(key: string): { ok: boolean; steps: Step[] } {
  const verdicts = replay(trip.cml.recs, CHANGES.find((c) => c.key === key)!.change);
  const steps = left(trip).map((r, i) => ({ op: r.op, what: r.what, ...verdicts[i] }));
  return { ok: steps.every((s) => s.ok), steps };
}

export function git(key: string): { merge: boolean; rebase: boolean; mergeSays: string[]; rebaseSays: string[]; stoppedAt?: string } {
  const c = recorded.cases[key as keyof typeof recorded.cases];
  const talk = (lines: string[]) => lines.filter((t) => !/^(hint:|Rebasing|Auto-merging|Could not apply|Automatic merge failed)/.test(t) && !/^ /.test(t));
  return { merge: c.merge.clean, rebase: c.rebase.clean, mergeSays: talk(c.merge.says), rebaseSays: talk(c.rebase.says), stoppedAt: (c.rebase as { stopped_at?: string }).stopped_at };
}
