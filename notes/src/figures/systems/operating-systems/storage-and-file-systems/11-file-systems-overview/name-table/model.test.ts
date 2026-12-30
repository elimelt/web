import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { command, edit, follow, isHeld, names, parse, run, start, type State, used } from "./model.ts";
import { after, OPENING, render, volumeHtml } from "./render.ts";

const lab = new URL("../../../../../../../content/systems/operating-systems/storage-and-file-systems/11-file-systems-overview-experiments/", import.meta.url);
const read = (name: string): string => readFileSync(new URL(name, lab), "utf8");
const sessions: string[][] = JSON.parse(read("sessions.json"));
const recorded: { sessions: [string, string[], string | null, number[]][][] } = JSON.parse(read("recorded.json"));

/** The state in the form of a recorded step; `same` pairs our numbers with the recorded ones. */
function compare(s: State, step: [string, string[], string | null, number[]], same: Map<string, string>, where: string): void {
  const pair = (ours: string, theirs: string) => {
    if (!same.has(ours)) {
      assert.ok(![...same.values()].includes(theirs), `${where}: ${theirs} stands for two files`);
      same.set(ours, theirs);
    }
    assert.equal(same.get(ours), theirs, where);
  };
  const rows = s.rows.flatMap((r, vol) => r.map((x) => ({ vol, ...x, path: `${["/srv", "/mnt"][vol]}/${x.name}` }))).sort((a, b) => a.vol - b.vol || (a.path < b.path ? -1 : 1));
  assert.deepEqual(rows.map((r) => r.path), step[1].map((l) => l.split(" ")[0]), where);
  rows.forEach((r, i) => {
    const [head, path, to] = step[1][i].split(" > ");
    const [, no, links, size] = head.split(" ");
    const f = s.files[r.vol].get(r.no)!;
    pair(`${r.vol}:${r.no}`, no);
    assert.equal(names(s, r.vol, r.no).length, Number(links), where);
    assert.equal(f.size, Number(size), where);
    assert.equal(f.path, path, where);
    if (path !== undefined) {
      const at = follow(s, path, r.vol);
      if (at) pair(`${at.vol}:${at.no}`, to);
      else assert.equal(to, "nowhere", where);
    }
  });
  if (s.held === null) assert.equal(step[2], null, where);
  else {
    const [no, links, size] = step[2]!.split(" ");
    pair(`0:${s.held}`, no);
    assert.equal(names(s, 0, s.held).length, Number(links), where);
    assert.equal(s.files[0].get(s.held)!.size, Number(size), where);
  }
  // A file in many pieces takes a block of its own to list them, which the model leaves out.
  for (const vol of [0, 1]) assert.ok([0, 4, 8].includes(step[3][vol] - used(s, vol) / 1024), `${where}: ${step[3][vol]} KiB used`);
  // A number may be given out again once its file is gone.
  for (const k of [...same.keys()]) if (!s.files[Number(k[0])].has(Number(k.slice(2)))) same.delete(k);
}

test("sixty sessions of rm, mv and ln leave what they left on two ext4 volumes", () => {
  assert.equal(sessions.length, 60);
  let steps = 0;
  sessions.forEach((lines, k) => {
    let s = start();
    const same = new Map<string, string>();
    compare(s, recorded.sessions[k][0], same, `session ${k}, start`);
    lines.forEach((line, i) => {
      const op = parse(line);
      assert.equal(command(op), line);
      const r = run(s, op);
      const where = `session ${k}, ${lines.slice(0, i + 1).join("; ")}`;
      assert.equal(r.error ?? "", recorded.sessions[k][i + 1][0], where);
      assert.ok(r.note, where);
      s = r.state;
      compare(s, recorded.sessions[k][i + 1], same, where);
      steps++;
    });
  });
  assert.ok(steps > 750);
});

test("an edit of a row is the command a reader would type", () => {
  const s = start();
  const line = (...a: Parameters<typeof edit>) => {
    const op = edit(...a);
    return op && ("why" in op ? op.why : command(op));
  };
  assert.equal(line(s, 0, 0, "", "12"), "rm app.log");
  assert.equal(line(s, 0, 0, "app.log.1", "12"), "mv app.log app.log.1");
  assert.equal(line(s, 0, 0, "/mnt/", "12"), "mv app.log /mnt/app.log");
  assert.equal(line(s, 0, 0, "app.log", "12"), null);
  assert.equal(line(s, 0, 0, "app.log", "13"), "ln -f notes.txt app.log");
  assert.equal(line(s, 0, 3, "shared.txt", "13"), "ln notes.txt shared.txt");
  assert.equal(line(s, 0, 3, "link.txt", "notes.txt"), "ln -s notes.txt link.txt");
  assert.equal(line(s, 1, 1, "x", "12"), "ln /mnt/photos.tar /mnt/x");
  assert.equal(line(s, 1, 1, "x", "14"), "ln clip.mp4 /mnt/x");
  assert.equal(line(s, 0, 3, "it's mine", "13"), "ln notes.txt 'it'\\''s mine'");
  assert.equal(line(s, 0, 3, "", ""), null);
  for (const [name, no] of [["x", ""], ["", "13"], ["a/b", "13"], ["..", "13"], ["x", "99"]]) assert.match(line(s, 0, 3, name, no)!, /^(Which|A row|A name|There is no)/);
  const gone = after(OPENING).state;
  assert.equal(line(gone, 0, 2, "app.log", "12"), "ln -L /proc/812/fd/3 app.log");
  assert.equal(line(gone, 0, 0, "notes.txt", "12"), "ln -Lf /proc/812/fd/3 notes.txt");
});

test("every file on the page has an arrow to it, and text from the reader is escaped", () => {
  for (const lines of sessions) {
    const { state } = after(lines.join(" ; "));
    for (const vol of [0, 1]) {
      for (const no of state.files[vol].keys()) assert.ok(names(state, vol, no).length || isHeld(state, vol, no));
      const html = volumeHtml(state, vol);
      assert.equal(html.match(/class="nt-(name|open)"/g)?.length ?? 0, state.rows[vol].length + (vol === 0 && state.held !== null ? 1 : 0));
      assert.ok(!/NaN|undefined|-1px/.test(html), lines.join());
    }
  }
  const s = run(start(), { do: "ln -s", path: "<b>", to: { vol: 0, name: '"><img>' } }).state;
  assert.ok(!/<img>|<b><\/code>|<b>"/.test(volumeHtml(s, 0)));
  assert.match(render(), /open in logger|, open/);
});

test("the page's terminal text and the figure tell the same story", () => {
  const { state } = after(OPENING);
  assert.match(read("session.txt"), /53M +6\.7M\n\$ rm app\.log\n.*\n.*\n +53M +6\.7M/);
  assert.equal(Math.ceil(used(state, 0) / 2 ** 20), 53);
});
