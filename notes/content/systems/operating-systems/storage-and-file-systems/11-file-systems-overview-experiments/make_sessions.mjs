// Random edits of the two tables, as the commands the figure makes of them.
//   node make_sessions.mjs > sessions.json
import { command, edit, run, start } from "../../../../../src/figures/systems/operating-systems/storage-and-file-systems/11-file-systems-overview/name-table/model.ts";

let seed = 11;
const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
const pick = (xs) => xs[rnd(xs.length)];
const NAMES = ["app.log", "notes.txt", "clip.mp4", "photos.tar", "a", "b"];
const PATHS = ["notes.txt", "a", "b", "app.log", "/mnt/a", "/srv/b", "../mnt/photos.tar", "gone"];

const sessions = [
  ["rm app.log", "ln -L /proc/812/fd/3 app.log", ": > /proc/812/fd/3", "kill 812"],
  ["mv app.log /mnt/app.log", "rm notes.txt", "mv /mnt/app.log app.log", "kill 812", "mv /mnt/app.log app.log"],
  ["rm app.log", "ln -Lf /proc/812/fd/3 notes.txt", "ln -L /proc/812/fd/3 /mnt/a"],
  ["ln notes.txt a", "sed -i s/hello/goodbye/ notes.txt", "mv a notes.txt"],
];
while (sessions.length < 60) {
  let s = start();
  const lines = [];
  while (lines.length < 14) {
    const vol = rnd(2);
    const rows = s.rows[vol];
    const i = rnd(rows.length + 1);
    const at = rows[i];
    const what = rnd(20);
    let op;
    if (what === 0 && s.held !== null) op = { do: "kill" };
    else if (what === 1 && s.held !== null && s.files[0].get(s.held).size) op = { do: "empty" };
    else if (what < 5 && at) op = edit(s, vol, i, "", "");
    else {
      const name = (rnd(4) ? "" : pick(["/srv/", "/mnt/"])) + pick(NAMES);
      const to = rnd(4) ? String(12 + rnd(5)) : pick(PATHS);
      op = at && rnd(3) ? edit(s, vol, i, name, String(at.no)) : edit(s, vol, i, at?.name ?? name, to);
    }
    if (!op || "why" in op) continue;
    lines.push(command(op));
    s = run(s, op).state;
  }
  sessions.push(lines);
}
console.log(JSON.stringify(sessions, null, 0).replaceAll("],[", "],\n["));
