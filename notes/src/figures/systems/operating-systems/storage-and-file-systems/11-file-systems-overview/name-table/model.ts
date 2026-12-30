// Two volumes as tables of names and file numbers, and a program that keeps
// one file open. An edit of a table becomes the shell command that does the
// same, and run() answers as that command did on two real ext4 volumes: the
// test replays 60 recorded sessions (record.py, recorded.json).

export const VOLUMES = ["/srv", "/mnt"] as const;
export const MB = 1 << 20;
/** From df on the recorded volumes, in bytes: what can be used, and what ext4 has taken already. */
export const SIZE = 61_530_112;
export const OWN = 24_576;
/** mv copies in pieces of this size. */
const PIECE = 131_072;
/** The descriptor through which logger holds its file. */
export const HELD = "/proc/812/fd/3";
export const MAX_ROWS = 8;

export interface Row { name: string; no: number }
export interface File { size: number; path?: string }
export interface State {
  rows: Row[][];
  files: Map<number, File>[];
  /** The file number on /srv that logger has open. */
  held: number | null;
}
export interface Place { vol: number; name: string }

export type Op =
  | { do: "rm"; at: Place }
  | { do: "mv"; from: Place; to: Place }
  | { do: "ln"; from: Place; to: Place; force?: boolean }
  | { do: "ln -s"; path: string; to: Place; force?: boolean }
  | { do: "ln -L"; to: Place; force?: boolean }
  | { do: "sed"; at: Place }
  | { do: "empty" }
  | { do: "kill" };

export interface Result { state: State; error?: string; note: string }

export const start = (): State => ({
  rows: [
    [{ name: "app.log", no: 12 }, { name: "notes.txt", no: 13 }, { name: "clip.mp4", no: 14 }],
    [{ name: "photos.tar", no: 12 }],
  ],
  files: [
    new Map([[12, { size: 40 * MB }], [13, { size: 6 }], [14, { size: 12 * MB }]]),
    new Map([[12, { size: 6 * MB }]]),
  ],
  held: 12,
});

const copy = (s: State): State => ({ rows: s.rows.map((r) => r.map((x) => ({ ...x }))), files: s.files.map((f) => new Map(f)), held: s.held });

export const names = (s: State, vol: number, no: number): string[] => s.rows[vol].filter((r) => r.no === no).map((r) => r.name);
export const isHeld = (s: State, vol: number, no: number): boolean => vol === 0 && s.held === no;
const blocks = (f: File): number => (f.path === undefined ? Math.ceil(f.size / 4096) * 4096 : 0);
export const used = (s: State, vol: number): number => [...s.files[vol].values()].reduce((n, f) => n + blocks(f), OWN);
export const free = (s: State, vol: number): number => SIZE - used(s, vol);
const row = (s: State, p: Place): Row | undefined => s.rows[p.vol].find((r) => r.name === p.name);
/** A file lasts while a row or an open file refers to it. */
const sweep = (s: State): void => {
  s.files.forEach((files, vol) => {
    for (const no of [...files.keys()]) if (!names(s, vol, no).length && !isHeld(s, vol, no)) files.delete(no);
  });
};
const lowest = (files: Map<number, File>): number => {
  let no = 12;
  while (files.has(no)) no++;
  return no;
};

/** Where a path leads, from the top directory of a volume, through symbolic links; null if nowhere. */
export function follow(s: State, path: string, vol: number, hops = 0): { vol: number; no: number } | null {
  const parts = path.split("/").filter((p) => p && p !== ".");
  if (path.startsWith("/") || parts[0] === "..") {
    while (parts[0] === "..") parts.shift();
    vol = VOLUMES.indexOf(`/${parts.shift()}` as "/srv");
  }
  if (vol < 0 || parts.length !== 1 || path.endsWith("/")) return null;
  const at = s.rows[vol].find((r) => r.name === parts[0]);
  if (!at) return null;
  const to = s.files[vol].get(at.no)!.path;
  if (to === undefined) return { vol, no: at.no };
  return hops < 40 ? follow(s, to, vol, hops + 1) : null;
}

export const size = (n: number): string => (n >= MB ? `${Math.round(n / MB)} MB` : `${n} byte${n === 1 ? "" : "s"}`);
const list = (xs: string[]): string => (xs.length < 2 ? xs.join() : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const quote = (w: string): string => (/^[\w./@%+=:,-]+$/.test(w) ? w : `'${w.replace(/'/g, `'\\''`)}'`);
const show = (p: Place): string => quote(p.vol ? `${VOLUMES[p.vol]}/${p.name}` : p.name.startsWith("-") ? `./${p.name}` : p.name);

export function command(op: Op): string {
  switch (op.do) {
    case "rm": return `rm ${show(op.at)}`;
    case "mv": return `mv ${show(op.from)} ${show(op.to)}`;
    case "ln": return `ln ${op.force ? "-f " : ""}${show(op.from)} ${show(op.to)}`;
    case "ln -s": return `ln -s${op.force ? "f" : ""} ${op.path.startsWith("-") ? "-- " : ""}${quote(op.path)} ${show(op.to)}`;
    case "ln -L": return `ln -L${op.force ? "f" : ""} ${HELD} ${show(op.to)}`;
    case "sed": return `sed -i s/hello/goodbye/ ${show(op.at)}`;
    case "empty": return `: > ${HELD}`;
    case "kill": return "kill 812";
  }
}

/** What became of the file that a row used to lead to. */
function fate(s: State, vol: number, no: number, was: File): string {
  const left = names(s, vol, no);
  if (left.length) return `File ${no} stays: ${list(left)} still ${left.length > 1 ? "lead" : "leads"} to it.`;
  if (isHeld(s, vol, no)) return `No name leads to file ${no} now, but logger has it open, ${blocks(was) ? `so its ${size(was.size)} stay in use` : "so it stays"}.`;
  return `Nothing referred to file ${no} any more, so it is gone${blocks(was) >= MB ? `, and ${size(was.size)} came free` : ""}.`;
}

/** Runs a command. After an error the tables are as they were, but for a copy that ran out of room. */
export function run(from: State, op: Op): Result {
  const s = copy(from);
  const no = (error: string, note: string): Result => ({ state: from, error, note });
  const put = (p: Place, n: number): string => {
    const there = row(s, p);
    if (!there) {
      s.rows[p.vol].push({ name: p.name, no: n });
      return "";
    }
    const old = there.no;
    const was = s.files[p.vol].get(old)!;
    there.no = n;
    sweep(s);
    return ` ${fate(s, p.vol, old, was)}`;
  };
  const cut = (p: Place): void => {
    s.rows[p.vol] = s.rows[p.vol].filter((r) => r.name !== p.name);
  };
  switch (op.do) {
    case "rm": {
      const at = row(s, op.at)!;
      const was = s.files[op.at.vol].get(at.no)!;
      cut(op.at);
      sweep(s);
      return { state: s, note: fate(s, op.at.vol, at.no, was) };
    }
    case "mv": {
      const a = row(s, op.from)!;
      const b = row(s, op.to);
      const file = s.files[op.from.vol].get(a.no)!;
      const at = file.path === undefined ? null : follow(s, file.path, op.from.vol);
      if (b && at?.vol === op.to.vol && at.no === b.no) return no(`mv: '${show(op.from)}' and '${show(op.to)}' are the same file`, `${op.from.name} leads to ${op.to.name}, and mv won't replace a file by a link to it.`);
      if (op.from.vol === op.to.vol) {
        if (b?.no === a.no) return no(`mv: '${show(op.from)}' and '${show(op.to)}' are the same file`, `Both rows lead to file ${a.no} already, so there is nothing to change, and both stay.`);
        if (!b) {
          a.name = op.to.name;
          return { state: s, note: `One row changed. File ${a.no} was not touched${isHeld(s, op.to.vol, a.no) ? ", and logger still writes to it" : ""}.` };
        }
        cut(op.from);
        return { state: s, note: `${op.to.name} now leads to file ${a.no}.${put(op.to, a.no)}` };
      }
      // mv removes what has the new name, then copies.
      if (b) {
        cut(op.to);
        sweep(s);
      }
      const room = free(s, op.to.vol);
      const n = lowest(s.files[op.to.vol]);
      s.rows[op.to.vol].push({ name: op.to.name, no: n });
      if (room < blocks(file)) {
        const got = Math.floor(room / PIECE) * PIECE;
        s.files[op.to.vol].set(n, { size: got });
        return { state: s, error: `mv: error writing '${show(op.to)}': No space left on device`, note: `Another volume needs a copy, and this one didn't fit. mv left the first ${size(got)} behind as file ${n}, and the original is where it was.` };
      }
      s.files[op.to.vol].set(n, { ...file });
      cut(op.from);
      sweep(s);
      return { state: s, note: `${file.path === undefined ? `${size(file.size)} were copied` : "The link was copied"} into a new file, number ${n} on ${VOLUMES[op.to.vol]}, and the old row was removed. ${fate(s, op.from.vol, a.no, file)}` };
    }
    case "ln": {
      const a = row(s, op.from)!;
      const what = `ln: failed to create hard link '${show(op.to)}'`;
      if (row(s, op.to) && !op.force) return no(`${what}: File exists`, `A name can be in a directory only once.`);
      if (op.from.vol !== op.to.vol) return no(`${what} => '${show(op.from)}': Invalid cross-device link`, `Number ${a.no} belongs to ${VOLUMES[op.from.vol]}. A row can lead only to a file on its own volume.`);
      const more = put(op.to, a.no);
      const n = names(s, op.to.vol, a.no).length;
      return { state: s, note: `File ${a.no} now has ${n} names, and takes no more room than before.${more}` };
    }
    case "ln -L": {
      const n = s.held!;
      const what = `ln: failed to create hard link '${show(op.to)}'`;
      if (row(s, op.to) && !op.force) return no(`${what}: File exists`, `A name can be in a directory only once.`);
      if (op.to.vol) return no(`${what} => '${HELD}': Invalid cross-device link`, `Number ${n} belongs to /srv. A row can lead only to a file on its own volume.`);
      return no(`${what} => '${HELD}': No such file or directory`, `File ${n} still exists, but the kernel gives no new name to a file that has lost its last one.`);
    }
    case "ln -s": {
      if (row(s, op.to) && !op.force) return no(`ln: failed to create symbolic link '${show(op.to)}': File exists`, `A name can be in a directory only once.`);
      // ln looks the path up from /srv, and won't replace a file by a link to that same file.
      const old = row(s, op.to);
      const at = follow(s, op.path, 0);
      const itself = op.path === op.to.name || op.path === `${VOLUMES[op.to.vol]}/${op.to.name}`;
      if (old && at?.vol === op.to.vol && at.no === old.no && (itself || names(s, at.vol, at.no).length === 1)) {
        return no(`ln: '${op.path}' and '${show(op.to)}' are the same file`, "The link would replace the very file it is meant to lead to.");
      }
      const n = lowest(s.files[op.to.vol]);
      s.files[op.to.vol].set(n, { size: new TextEncoder().encode(op.path).length, path: op.path });
      const more = put(op.to, n);
      const to = follow(s, op.path, op.to.vol);
      return { state: s, note: `File ${n} is new, and all it holds is the path ${op.path}. ${to ? `That leads to file ${to.no}${to.vol === op.to.vol ? "" : ` on ${VOLUMES[to.vol]}`} now.` : "Nothing has that name now, so it leads nowhere."}${more}` };
    }
    case "sed": {
      const a = row(s, op.at)!;
      const was = s.files[op.at.vol].get(a.no)!;
      const n = lowest(s.files[op.at.vol]);
      s.files[op.at.vol].set(n, { size: was.size + 2 });
      return { state: s, note: `sed wrote a new file, number ${n}, and gave it the old name.${put(op.at, n)}` };
    }
    case "empty": {
      const f = s.files[0].get(s.held!)!;
      s.files[0].set(s.held!, { size: 0 });
      return { state: s, note: `File ${s.held} is still there and still open, with nothing in it. ${size(f.size)} came free.` };
    }
    case "kill": {
      const n = s.held!;
      const was = s.files[0].get(n)!;
      s.held = null;
      sweep(s);
      return { state: s, note: fate(s, 0, n, was) };
    }
  }
}

/** The command that turns row `i` of a volume (or the empty row after the last) into this text, or why there is none. */
export function edit(s: State, vol: number, i: number, name: string, target: string): Op | { why: string } | null {
  const old: Row | undefined = s.rows[vol][i];
  target = target.trim();
  if (!name && !target && !old) return null;
  if (old && (!name || !target)) return { do: "rm", at: { vol, name: old.name } };
  if (!target) return { why: `Which file should ${name} lead to? Write its number, or a path for a symbolic link.` };
  if (!name) return { why: "A row needs a name too." };
  const m = /^(\/srv|\/mnt)\/(.*)$/.exec(name);
  const to: Place = m ? { vol: VOLUMES.indexOf(m[1] as "/srv"), name: m[2] || old?.name || "" } : { vol, name };
  if (!to.name || to.name === "." || to.name === ".." || to.name.includes("/")) return { why: "A name can't be empty, . or .., and can't contain a slash." };
  const renamed = old && (to.vol !== vol || to.name !== old.name);
  if (renamed) return { do: "mv", from: { vol, name: old.name }, to };
  if (old && target === String(old.no)) return null;
  const force = !!old;
  if (!/^\d+$/.test(target)) return { do: "ln -s", path: target, to, force };
  const no = Number(target);
  const at = (v: number): Row | undefined => s.rows[v].find((r) => r.no === no);
  // On this volume first: the same number on the other one is another file.
  if (at(to.vol)) return { do: "ln", from: { vol: to.vol, name: at(to.vol)!.name }, to, force };
  if (s.held === no) return { do: "ln -L", to, force };
  const other = 1 - to.vol;
  if (at(other)) return { do: "ln", from: { vol: other, name: at(other)!.name }, to, force };
  return { why: `There is no file ${no} on ${VOLUMES[to.vol]}, and no command makes a row that leads to nothing.` };
}

/** Reads the few commands that the text and the recordings use. */
export function parse(line: string): Op {
  const w = line.split(" ");
  const place = (p: string): Place => (p.startsWith("/mnt/") ? { vol: 1, name: p.slice(5) } : { vol: 0, name: p });
  if (w[0] === "rm") return { do: "rm", at: place(w[1]) };
  if (w[0] === "mv") return { do: "mv", from: place(w[1]), to: place(w[2]) };
  if (w[0] === "sed") return { do: "sed", at: place(w[3]) };
  if (w[0] === "kill") return { do: "kill" };
  if (w[0] === ":") return { do: "empty" };
  if (w[0] === "ln") {
    const force = /^-\w*f/.test(w[1]);
    if (w[1].startsWith("-s")) return { do: "ln -s", path: w[2], to: place(w[3]), force };
    if (w[1].startsWith("-L")) return { do: "ln -L", to: place(w[3]), force };
    const [a, b] = w.slice(force ? 2 : 1);
    return { do: "ln", from: place(a), to: place(b), force };
  }
  throw new Error(`can't read: ${line}`);
}
