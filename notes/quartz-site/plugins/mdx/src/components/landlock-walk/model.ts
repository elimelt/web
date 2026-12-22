// Landlock's file-open check, as Linux 6.18 does it (security/landlock/fs.c
// hook_file_open -> is_access_to_paths_allowed, ruleset.c
// landlock_init_layer_masks and landlock_unmask_layers):
//
//   - Each layer (one landlock_restrict_self call) handles a set of rights.
//     For the right the open needs, a layer that handles it starts with that
//     right still to grant; a layer that does not handle it never checks it.
//   - The walk starts at the opened file itself and climbs one dentry at a
//     time toward the real root. At each one, every layer with a rule there
//     clears the rights its rule grants from its own mask.
//   - It stops as soon as every layer's mask is empty: the open is allowed.
//     Reaching / with any mask left: EACCES.
//
// Setup follows security/landlock/syscalls.c and ruleset.c:
// landlock_create_ruleset with nothing handled fails with ENOMSG;
// landlock_add_rule with no rights fails with ENOMSG (here an empty row is
// simply no rule), and with a right the ruleset does not handle, EINVAL.
// Two rules of one layer on the same directory merge into their union.

import { SCENARIOS, type Scenario } from "./data";

export const EXEC = 1;
export const WRITE = 2;
export const READ = 4;
export const RIGHTS: { bit: number; letter: string; name: string; access: Access }[] = [
  { bit: READ, letter: "r", name: "read_file", access: "read" },
  { bit: WRITE, letter: "w", name: "write_file", access: "write" },
  { bit: EXEC, letter: "x", name: "execute", access: "execute" },
];
export type Access = "read" | "write" | "execute";
export const ACCESS_BIT: Record<Access, number> = { read: READ, write: WRITE, execute: EXEC };

export const MAX_LAYERS = 3;

export interface TreeNode {
  /** The key rules use: "/" and "/tmp..." are absolute, the rest relative to /tmp/ll as in matrix.py. */
  key: string;
  name: string;
  depth: number;
  dir: boolean;
  parent: string | null;
}

const node = (key: string, name: string, depth: number, dir: boolean, parent: string | null): TreeNode => ({ key, name, depth, dir, parent });

/** The tree matrix.py made, listed in display order, from the real root down. */
export const TREE: TreeNode[] = [
  node("/", "/", 0, true, null),
  node("/tmp", "tmp", 1, true, "/"),
  node("/tmp/ll", "ll", 2, true, "/tmp"),
  node("a", "a", 3, true, "/tmp/ll"),
  node("a/b", "b", 4, true, "a"),
  node("a/b/c", "c", 5, true, "a/b"),
  node("a/b/c/f1", "f1", 6, false, "a/b/c"),
  node("a/f0", "f0", 4, false, "a"),
  node("a/x", "x", 4, true, "a"),
  node("a/x/f2", "f2", 5, false, "a/x"),
  node("y", "y", 3, true, "/tmp/ll"),
  node("y/f3", "f3", 4, false, "y"),
];
export const DIRS = TREE.filter((n) => n.dir).map((n) => n.key);
export const FILES = TREE.filter((n) => !n.dir).map((n) => n.key);
const BY_KEY = new Map(TREE.map((n) => [n.key, n]));

/** The full path of a tree key. */
export function fullPath(key: string): string {
  return key.startsWith("/") ? key : `/tmp/ll/${key}`;
}

export interface Layer {
  handled: number;
  /** Rights each directory's rule grants; a missing or 0 entry is no rule. */
  rules: Record<string, number>;
}

export const letters = (mask: number) => RIGHTS.filter((r) => mask & r.bit).map((r) => r.letter).join("");
export const names = (mask: number) => RIGHTS.filter((r) => mask & r.bit).map((r) => r.access).join(" and ");

export interface SetupError {
  errno: "ENOMSG" | "EINVAL";
  layer: number;
  dir: string | null;
  text: string;
}

/** The first call that fails while the layers are built in order, or null. */
export function setupError(layers: Layer[]): SetupError | null {
  for (let i = 0; i < layers.length; i++) {
    const l = layers[i];
    if (!l.handled) {
      return { errno: "ENOMSG", layer: i, dir: null, text: `landlock_create_ruleset fails with ENOMSG: layer ${i + 1} handles no right.` };
    }
    for (const d of DIRS) {
      const g = l.rules[d] ?? 0;
      if (g & ~l.handled) {
        return {
          errno: "EINVAL",
          layer: i,
          dir: d,
          text: `landlock_add_rule fails with EINVAL: the rule on ${fullPath(d)} in layer ${i + 1} grants ${names(g & ~l.handled)}, which layer ${i + 1} does not handle.`,
        };
      }
    }
  }
  return null;
}

export interface WalkStep {
  key: string;
  /** Rights each layer's rule at this dentry grants (0: no rule). */
  rules: number[];
  /** Each layer's remaining mask after this dentry. */
  masks: number[];
}

export interface Walk {
  access: Access;
  /** Each layer's mask before the walk: the requested right if the layer handles it. */
  start: number[];
  steps: WalkStep[];
  allowed: boolean;
  /** No layer handles the requested right, so Landlock does not walk at all. */
  unchecked: boolean;
}

/**
 * is_access_to_paths_allowed for one request over a chain of dentries from
 * the opened file up to the root. ruleAt(key, layer) is the rights that
 * layer's rule on that dentry grants.
 */
export function walkChain(chain: string[], handled: number[], ruleAt: (key: string, layer: number) => number, request: number): Omit<Walk, "access"> {
  const start = handled.map((h) => h & request);
  const steps: WalkStep[] = [];
  if (start.every((m) => m === 0)) return { start, steps, allowed: true, unchecked: true };
  const masks = [...start];
  for (const key of chain) {
    const rules = handled.map((_, i) => ruleAt(key, i));
    for (let i = 0; i < masks.length; i++) masks[i] &= ~rules[i];
    steps.push({ key, rules, masks: [...masks] });
    if (masks.every((m) => m === 0)) return { start, steps, allowed: true, unchecked: false };
  }
  return { start, steps, allowed: false, unchecked: false };
}

/** The dentries the walk climbs for a file: the file itself, then each parent up to /. */
export function chainOf(file: string): string[] {
  const out: string[] = [];
  for (let n = BY_KEY.get(file); n; n = n.parent ? BY_KEY.get(n.parent) : undefined) out.push(n.key);
  return out;
}

export function walk(layers: Layer[], file: string, access: Access): Walk {
  const w = walkChain(
    chainOf(file),
    layers.map((l) => l.handled),
    (key, i) => layers[i].rules[key] ?? 0,
    ACCESS_BIT[access],
  );
  return { access, ...w };
}

export type Outcome = { kind: "setup"; error: SetupError } | { kind: "walk"; walk: Walk; errno: 0 | 13 };

export function decide(layers: Layer[], file: string, access: Access): Outcome {
  const error = setupError(layers);
  if (error) return { kind: "setup", error };
  const w = walk(layers, file, access);
  return { kind: "walk", walk: w, errno: w.allowed ? 0 : 13 };
}

/** A scenario's layers in the model's form; several rules on one directory merge. */
export function scenarioLayers(s: Scenario): Layer[] {
  return s.layers.map(([handled, rules]) => {
    const r: Record<string, number> = {};
    for (const [d, g] of rules) r[d] = (r[d] ?? 0) | g;
    return { handled, rules: r };
  });
}

const sameLayers = (a: Layer[], b: Layer[]) =>
  a.length === b.length && a.every((l, i) => l.handled === b[i].handled && DIRS.every((d) => (l.rules[d] ?? 0) === (b[i].rules[d] ?? 0)));

/** The recorded scenario these layers equal, if any. */
export function matchScenario(layers: Layer[]): number {
  return SCENARIOS.findIndex((s) => sameLayers(scenarioLayers(s), layers));
}

/** What Linux 6.18 recorded for these layers, file and access, if the experiment covered them. */
export function recorded(layers: Layer[], file: string, access: Access): { errno: number | string } | null {
  const i = matchScenario(layers);
  if (i < 0) return null;
  const res = SCENARIOS[i].results;
  if ("setup_error" in res) return { errno: String(res.setup_error) };
  const v = res[`${file}:${access}`];
  return v === undefined ? null : { errno: v as number };
}

export interface Preset {
  key: string;
  scenario: number;
  file: string;
  access: Access;
}

export const PRESETS: Preset[] = SCENARIOS.map((_, i) => ({ key: `s${i + 1}`, scenario: i, file: "a/b/c/f1", access: "write" as Access }));
// Pick a file and access for each scenario that shows its point.
PRESETS[0].file = "a/f0"; PRESETS[0].access = "read";
PRESETS[2].file = "a/f0"; PRESETS[2].access = "read";
PRESETS[3].file = "y/f3"; PRESETS[3].access = "write";
PRESETS[4].file = "y/f3"; PRESETS[4].access = "read";

export function presetKey(v: unknown): string {
  return PRESETS.some((p) => p.key === v) ? (v as string) : PRESETS[0].key;
}

export function fileKey(v: unknown, fallback: string): string {
  if (typeof v !== "string") return fallback;
  return FILES.find((f) => f === v || f.endsWith(`/${v}`)) ?? fallback;
}

export function accessKey(v: unknown, fallback: Access): Access {
  return v === "read" || v === "write" || v === "execute" ? v : fallback;
}

/** A blank layer for the editor: handles read and write, no rules. */
export const blankLayer = (): Layer => ({ handled: READ | WRITE, rules: {} });

/**
 * The benchmark's path, /tmp/llb/d1/.../dDEPTH/f (llbench.c), as a chain for
 * walkChain, and the dentries the walk checks with one layer's rule on the
 * leaf directory or on /.
 */
export function benchChecks(depth: number, where: "leaf" | "root"): number {
  const chain = ["f", ...Array.from({ length: depth }, (_, i) => `d${depth - i}`), "llb", "tmp", "/"];
  const ruleKey = where === "leaf" ? `d${depth}` : "/";
  const w = walkChain(chain, [READ | WRITE], (k) => (k === ruleKey ? READ : 0), READ);
  return w.steps.length;
}
