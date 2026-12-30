import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { KINDS, act, can, facts, start, type Action, type State } from "./model.ts";
import { why } from "./render.ts";

const file = new URL("../../../../../../../content/systems/operating-systems/ebpf/overview-experiments/lifetime.jsonl", import.meta.url);
interface Row { attach: State["how"]; loader: boolean; pins: State["pins"]; off: boolean; loaded: string[]; counted: number; walk?: number; action?: string }
const rows: Row[] = readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l));
const state = (r: Row): State => ({ how: r.attach, loader: r.loader, pins: r.pins, off: r.off });
const loaded = (s: State) => KINDS.filter((k) => facts(s).held[k]);

test("every state matches what Linux kept and counted", () => {
  const seen = new Set(rows.filter((r) => r.walk === undefined).map((r) => JSON.stringify(state(r))));
  assert.equal(seen.size, 48);
  for (const r of rows) {
    assert.deepEqual(loaded(state(r)), r.loaded, JSON.stringify(r));
    assert.equal(facts(state(r)).runs ? 20 : 0, r.counted, JSON.stringify(r));
  }
});

test("the recorded walks can be replayed action by action", () => {
  let s = start("link");
  let walk = -1;
  for (const r of rows.filter((r) => r.walk !== undefined)) {
    if (r.walk !== walk) s = { ...start(r.attach), pins: [] };
    walk = r.walk!;
    const a = r.action!.replace("kill", "end").replace(/^(un)?pin /, "") as Action;
    assert.ok(can(s, a), JSON.stringify(r));
    s = act(s, a);
    assert.deepEqual(s, state(r));
  }
  assert.ok(walk >= 19);
});

test("nothing impossible can be done, and every reachable state has its reason", () => {
  const all: Action[] = ["end", "detach", "with link", "with netlink", "link", "prog", "map"];
  const seen = new Map<string, State>([["", start("link")]]);
  for (const s of seen.values()) {
    assert.ok(why(s).length > 20);
    for (const a of all) {
      const t = act(s, a);
      for (const k of t.pins) assert.ok(facts(t).held[k]);
      seen.set(JSON.stringify(t), t);
    }
  }
  // Two starts, all but the states that need an object back once it is gone.
  assert.equal(new Set([...seen.values()].map((s) => JSON.stringify(s))).size, 48);
});
