// Eight ways to open /srv/secret, and what four sensors logged for each.
// Recorded on Linux 7.4 by runtime-monitoring-experiments/ways.c; the test
// compares LOG with that recording.

export interface Way { id: string; code: string; note: string }
export const WAYS: Way[] = [
  { id: "openat", code: 'openat("/srv/secret")', note: "" },
  { id: "open", code: 'open("/srv/secret")', note: "the oldest call" },
  { id: "openat2", code: 'openat2("/srv/secret")', note: "the newest" },
  { id: "symlink", code: 'openat("/srv/readme")', note: "a symbolic link to the file" },
  { id: "relative", code: 'openat(srv, "secret")', note: "srv is a directory opened before" },
  { id: "io_uring", code: 'io_uring: openat "/srv/secret"', note: "a request in shared memory" },
  { id: "handle", code: "open_by_handle_at(handle)", note: "a number the kernel gave out for the file" },
  { id: "cold", code: "openat(name)", note: "the page holding the name is not loaded yet" },
];

export type Sensor = "openat" | "calls" | "sleepable" | "file_open";
export const SENSORS: { id: Sensor; tab: string; about: string }[] = [
  { id: "openat", tab: "openat", about: "Runs when a process enters openat, and copies the name it passed." },
  { id: "calls", tab: "all four calls", about: "The same for open, openat, openat2 and open_by_handle_at." },
  { id: "sleepable", tab: "openat, may wait", about: "On openat again, but allowed to wait until a page is loaded." },
  { id: "file_open", tab: "file_open", about: "Runs inside the kernel, once it has found the file, and asks for that file's path." },
];

const FULL = "/srv/secret";
const N = null; // no line
const E = ""; // a line whose name could not be read
export const LOG: Record<Sensor, (string | null)[]> = {
  openat: [FULL, N, N, "/srv/readme", "secret", N, N, E],
  calls: [FULL, FULL, FULL, "/srv/readme", "secret", N, E, E],
  sleepable: [FULL, N, N, "/srv/readme", "secret", N, N, FULL],
  file_open: [FULL, FULL, FULL, FULL, FULL, FULL, FULL, FULL],
};

export type Verdict = "full" | "other" | "empty" | "none";
export function verdict(sensor: Sensor, way: number): Verdict {
  const said = LOG[sensor][way];
  return said === null ? "none" : said === "" ? "empty" : said === FULL ? "full" : "other";
}

export const named = (sensor: Sensor): number => WAYS.filter((_, i) => verdict(sensor, i) === "full").length;

export interface State {
  sensor: Sensor;
  /** The log is on show; otherwise the reader is marking expected misses. */
  shown: boolean;
  /** Rows the reader expects not to carry the full name. */
  misses: number[];
  /** Whether a guess was made for this sensor at all. */
  guessed: boolean;
  /** A row the text is talking about. */
  lit?: string;
}

export const start: State = { sensor: "openat", shown: true, misses: [], guessed: false };

/** Rows where the reader's guess and the recording differ. */
export const surprises = (s: State): number[] =>
  s.guessed ? WAYS.map((_, i) => i).filter((i) => (verdict(s.sensor, i) !== "full") !== s.misses.includes(i)) : [];

/** "calls" or "calls/io_uring": that sensor's log, with a row marked. */
export function parse(text: string): State | null {
  const [sensor, lit] = text.split("/");
  if (!SENSORS.some((s) => s.id === sensor) || (lit && !WAYS.some((w) => w.id === lit))) return null;
  return { sensor: sensor as Sensor, shown: true, misses: [], guessed: false, lit };
}
