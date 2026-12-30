// Record append on three copies of a file (GFS, section 3.3), and a reader
// with lines to switch on. Tested against append_model.py and read_back.py in
// the note's gfs-experiments folder, which say what the paper leaves open.

export const CHUNK = 56;
export const HALF = CHUNK / 2;
export const COPIES = ["P", "A", "B"] as const;
export const RECORDS: [string, string][] = [["a1", "rainbow"], ["b1", "sunspot"], ["a2", "owl"], ["b2", "comet"], ["a3", "tides"]];

/** A disk that fails once, while it writes this offset of the file. */
export type Fault = [copy: number, at: number];
export const START: Fault[] = [[2, 22]];

/** One mutation: the record's id or "pad", which try it is, its bytes, and the copies that failed. */
export type Entry = [id: string, attempt: number, start: number, end: number, failed: number[]];

export interface Run {
  /** The bytes of each copy, one character each. */
  copies: string[];
  log: Entry[];
}

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});

export function checksum(body: string): string {
  let c = 0xffffffff;
  for (let i = 0; i < body.length; i++) c = TABLE[(c ^ body.charCodeAt(i)) & 255] ^ (c >>> 8);
  return ((c ^ 0xffffffff) & 0xffff).toString(16).padStart(4, "0");
}

export const pack = (id: string, word: string): string => `${id.length + word.length}${checksum(word + id)}${word}${id}`;

export function appendAll(faults: Fault[], retry = true): Run {
  const left = new Set(faults.map(([r, o]) => `${r}:${o}`));
  const copies = ["", "", ""];
  const log: Entry[] = [];
  const queue = RECORDS.map(([id, word]) => ({ id, word, attempt: 1 }));
  let end = 0;
  while (queue.length) {
    const { id, word, attempt } = queue.shift()!;
    const data = pack(id, word);
    const room = CHUNK - (end % CHUNK);
    if (data.length > room) {
      log.push(["pad", 0, end, end + room, []]);
      end += room;
      for (let r = 0; r < 3; r++) copies[r] = copies[r].padEnd(end, "\0");
    }
    const start = end;
    end += data.length;
    const failed: number[] = [];
    for (let r = 0; r < 3 && failed[0] !== 0; r++) {
      let stop = start;
      while (stop < end && !left.has(`${r}:${stop}`)) stop++;
      if (stop < end) {
        left.delete(`${r}:${stop}`);
        failed.push(r);
      }
      if (stop > start) copies[r] = copies[r].padEnd(start, "\0") + data.slice(0, stop - start);
    }
    log.push([id, attempt, start, end, failed]);
    if (failed.length && retry) queue.splice(queue.length && queue[0].id[0] !== id[0] ? 1 : 0, 0, { id, word, attempt: attempt + 1 });
  }
  return { copies, log };
}

export const LINES = ["check", "id", "last"] as const;
export type Line = (typeof LINES)[number];

export interface Found {
  word: string;
  /** Where the record that gave the word its place in the result begins. */
  at: number;
}

/** read() of read_back.py, with only some of its lines. */
export function read(data: string, on: ReadonlySet<Line>): Found[] {
  const found = new Map<string | number, Found>();
  for (let i = 0; i < data.length; ) {
    const n = data.charCodeAt(i) - 48;
    if (!(n >= 1 && n <= 9)) {
      i++;
      continue;
    }
    const body = data.slice(i + 5, i + 5 + n);
    if (on.has("check") && checksum(body) !== data.slice(i + 1, i + 5)) {
      i++;
      continue;
    }
    const key = on.has("id") ? body.slice(-2) : i;
    if (on.has("last")) found.delete(key);
    found.set(key, { word: body.slice(0, -2), at: found.get(key)?.at ?? i });
    i += 5 + n;
  }
  return [...found.values()];
}

export interface State {
  faults: Fault[];
  retry: boolean;
  on: ReadonlySet<Line>;
}

/** "check+id", "none" or "check+id+last+quit": the lines switched on, and whether writers give up. */
export function parse(state: string): State {
  const words = state.split("+");
  return { faults: START, retry: !words.includes("quit"), on: new Set(LINES.filter((l) => words.includes(l))) };
}

const names = (of: number[]): string => {
  const list = of.map((r) => COPIES[r]);
  return list.length < 2 ? list.join() : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
};
const plural = (of: number[], one: string, many: string) => (of.length > 1 ? many : one);

/** What the readings show, worst first. Words are [text, emphasis]. */
export function verdict(run: Run, reads: Found[][]): { tone: "bad" | "mixed" | "good"; text: string } {
  const words = new Set(RECORDS.map(([, w]) => w));
  const where = (test: (r: Found[]) => boolean) => [0, 1, 2].filter((r) => test(reads[r]));
  const torn = where((r) => r.some((f) => !words.has(f.word)));
  const says: string[] = [];
  if (torn.length) says.push(`${names(torn)} ${plural(torn, "returns", "return")} a record that was cut off.`);
  const twice = where((r) => new Set(r.map((f) => f.word)).size < r.length);
  if (twice.length) says.push(`${names(twice)} ${plural(twice, "returns", "return")} a word more than once.`);
  if (says.length) return { tone: "bad", text: says.join(" ") };
  for (const [id, word] of RECORDS) {
    const has = where((r) => r.some((f) => f.word === word));
    if (has.length === 3) continue;
    const saved = run.log.some((e) => e[0] === id && !e[4].length);
    if (saved) return { tone: "bad", text: `${names([0, 1, 2].filter((r) => !has.includes(r)))} lost “${word}”, which was reported saved.` };
    if (has.length) {
      const not = [0, 1, 2].filter((r) => !has.includes(r));
      return { tone: "bad", text: `${names(has)} ${plural(has, "returns", "return")} “${word}” and ${names(not)} ${plural(not, "doesn’t", "don’t")}. Its writer was told that the append had failed.` };
    }
  }
  if (new Set(reads.map((r) => r.map((f) => f.word).join())).size > 1) return { tone: "mixed", text: "Every copy returns the same words, once each, but not in the same order." };
  return { tone: "good", text: "Every copy returns the same words, once each and in the same order." };
}
