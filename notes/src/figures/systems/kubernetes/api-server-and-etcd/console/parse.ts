// Reads what someone typed as one of the console's requests. It accepts the
// usual synonyms, a letter or two wrong, and arguments in any order, and says
// what it took each correction to mean.

import type { Data } from "./model.ts";

export type Request =
  | { verb: "get"; name: string }
  | { verb: "delete"; name: string }
  /** rv: a number, null to send none, undefined to send the copy's own. */
  | { verb: "put"; name: string; set: Data; rv?: number | null }
  | { verb: "patch"; name: string; set: Data; rv?: number | null }
  | { verb: "post"; name: string; set: Data }
  | { verb: "mira"; set: Data }
  | { verb: "list"; rv?: number }
  | { verb: "watch"; rv?: number }
  | { verb: "wait"; seconds: number }
  | { verb: "flood"; count: number };

export type Parsed = { request: Request; fixes: string[] } | { error: string; suggest: string[] };

const VERBS: Record<Request["verb"], string[]> = {
  get: ["get", "read", "show", "cat"],
  put: ["put", "update", "replace", "save", "edit", "set"],
  patch: ["patch", "apply", "merge"],
  post: ["post", "create", "add", "new"],
  delete: ["delete", "del", "remove", "rm"],
  list: ["list", "ls", "relist"],
  watch: ["watch", "follow", "resume"],
  wait: ["wait", "sleep"],
  flood: ["flood", "burst", "fill", "elsewhere"],
  mira: ["mira"],
};
const NOISE = new Set(["kubectl", "$", ">", "configmap", "configmaps", "cm", "the", "all", "of", "and", "with", "a", "as", "please", "/", "s", "sec", "secs", "seconds", "second", "writes", "exact", "resourceversionmatch"]);
export const LIMITS = { wait: 3600, flood: 2000 };

/** Edits between two words, counting two swapped neighbours as one. */
export function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** The nearest words within reach, all of them when they tie. */
export function near(word: string, words: string[]): string[] {
  const reach = word.length <= 2 ? 0 : word.length <= 4 ? 1 : 2;
  const all = words.map((w) => ({ w, d: distance(word, w) })).filter((x) => x.d <= reach);
  const best = Math.min(...all.map((x) => x.d));
  return all.filter((x) => x.d === best).map((x) => x.w);
}

const verbOf = (word: string): Request["verb"] => (Object.keys(VERBS) as Request["verb"][]).find((v) => VERBS[v].includes(word))!;
const RV = "(?:--)?(?:resource[\\s_-]?version|resourcevers\\w*|revision|rev|rv|r\\.?v\\.?|since|after|from|at|@)";

export function parse(line: string, known: { names: string[]; fields: string[] }): Parsed {
  const fixes: string[] = [];
  let rest = ` ${line.trim().toLowerCase().replace(/[‘’“”"'`,;{}]/g, " ")} `.replace(/resourceversionmatch\s*=\s*\w+/g, " ").replace(/\s(?:mira|client b)\s*:|\sclient b(?=\s)/, " mira ");
  if (!rest.trim()) return { error: "The line is empty.", suggest: [] };

  let rv: number | null | undefined;
  const none = new RegExp(`\\s(?:(?:no|without|drop)\\s+${RV}|${RV}\\s*[=:]?\\s*(?:none|no|null|unset|nil|-)|${RV}\\s*=)(?=\\s)`);
  const some = new RegExp(`\\s${RV}\\s*[=:]?\\s*(\\d{1,9})(?=\\s)`);
  if (none.test(rest)) {
    rv = null;
    rest = rest.replace(none, " ");
  } else {
    const m = some.exec(rest);
    if (m) {
      rv = Number(m[1]);
      rest = rest.replace(some, " ");
    }
  }

  const set: Data = {};
  rest = rest.replace(/\s([a-z][\w.-]*)\s*[=:]\s*([\w.@%+-]{1,20})(?=\s)/g, (_, k: string, v: string) => {
    let key = k;
    if (!known.fields.includes(k)) {
      const to = near(k, known.fields);
      if (to.length === 1) {
        key = to[0];
        fixes.push(`“${k}” read as ${key}`);
      }
    }
    set[key] = v;
    return " ";
  });
  const broken = /([\w.-]*)\s*=\s*(\S*)/.exec(rest);
  const named = Object.keys(set).find((k) => known.names.includes(k));
  if (named) return { error: `${named} is the ConfigMap. Name one of its fields.`, suggest: [`put ${named} log=warn`] };
  if (broken) return { error: `“${broken[0].trim().slice(0, 30)}” needs a word on each side of the =.`, suggest: ["put demo log=warn"] };

  const words = rest.split(/\s+/).filter((w) => w && !NOISE.has(w));
  const numbers = words.filter((w) => /^\d+[smh]?$/.test(w));
  let names = words.filter((w) => !/^\d+[smh]?$/.test(w)).flatMap((w) => w.split("/")).filter((w) => w && !NOISE.has(w));

  let verb: Request["verb"] | undefined;
  const every = Object.values(VERBS).flat();
  const at = names.findIndex((w) => every.includes(w));
  if (at >= 0) {
    verb = verbOf(names[at]);
    names = names.filter((_, i) => i !== at);
  } else if (names.length && !known.names.includes(names[0])) {
    const to = [...new Set(near(names[0], every).map(verbOf))];
    if (to.length === 1) {
      verb = to[0];
      fixes.push(`“${names[0]}” read as ${verb}`);
      names = names.slice(1);
    } else if (to.length > 1) {
      return { error: `“${names[0].slice(0, 20)}” could be ${to.join(" or ")}.`, suggest: to.slice(0, 3).map((v) => `${v} demo`) };
    }
  } else if (!names.length || known.names.includes(names[0])) {
    // No verb: a change is a save, a number is a position, a name is a read.
    verb = Object.keys(set).length ? "put" : numbers.length || typeof rv === "number" ? "watch" : names.length ? "get" : undefined;
  }
  if (!verb) {
    return { error: `“${line.trim().slice(0, 30)}” isn’t a request. The console accepts get, put, patch, post, delete, list, watch, wait and flood.`, suggest: ["get demo", "list", "watch rv=227"] };
  }

  const amount = (dflt: number, max: number): number => {
    const m = /^(\d+)([smh]?)$/.exec(numbers[0] ?? "");
    if (!m) return dflt;
    return Math.max(1, Math.min(max, Number(m[1]) * (m[2] === "m" ? 60 : m[2] === "h" ? 3600 : 1)));
  };
  if (verb === "wait") {
    const minutes = names.some((w) => /^min/.test(w));
    return { request: { verb, seconds: Math.min(LIMITS.wait, amount(60, LIMITS.wait) * (minutes ? 60 : 1)) }, fixes };
  }
  if (verb === "flood") return { request: { verb, count: amount(151, LIMITS.flood) }, fixes };
  if (verb === "mira") {
    if (!Object.keys(set).length) return { error: "Name the field that client B changes.", suggest: ["mira limit=50"] };
    return { request: { verb, set }, fixes };
  }
  if (verb === "get" && !names.length && rest.includes("configmaps")) verb = "list";
  if (verb === "list" || verb === "watch") {
    const from = typeof rv === "number" ? rv : numbers.length ? Number.parseInt(numbers[0], 10) : undefined;
    return { request: from === undefined ? { verb } : { verb, rv: from }, fixes };
  }

  let name = names[0] ?? "demo";
  if (verb === "post") {
    if (!names.length) return { error: "A new ConfigMap needs a name.", suggest: ["post third log=info"] };
    name = name.replace(/[^a-z0-9-]/g, "").slice(0, 20) || "third";
    return { request: { verb, name, set }, fixes };
  }
  if (!known.names.includes(name)) {
    const to = near(name, known.names);
    if (to.length === 1) {
      fixes.push(`“${name}” read as ${to[0]}`);
      name = to[0];
    }
    name = name.replace(/[^a-z0-9-]/g, "").slice(0, 20) || "demo";
  }
  if (verb === "get" || verb === "delete") return { request: { verb, name }, fixes };
  if (verb === "patch" && !Object.keys(set).length) return { error: "A patch needs at least one field.", suggest: [`patch ${name} log=warn`] };
  if (rv === undefined && numbers.length) rv = Number.parseInt(numbers[0], 10);
  return { request: { verb, name, set, ...(rv === undefined ? {} : { rv }) }, fixes };
}
