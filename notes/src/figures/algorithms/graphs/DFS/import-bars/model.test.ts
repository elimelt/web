import assert from "node:assert/strict";
import { test } from "node:test";
import { ADDABLE, FILES, added, moved, trace } from "./model.ts";
import { linesHtml, render } from "./render.ts";
import python from "../../../../../../content/algorithms/graphs/DFS-experiments/imports.json" with { type: "json" };

const states = python.states as unknown as Record<string, [string, number][]>;

test("every state closes in the order, and at the depth, that Python's importtime prints", () => {
  assert.deepEqual(Object.keys(states).sort(), ["", ...ADDABLE].sort());
  for (const [state, rows] of Object.entries(states)) {
    const t = trace(added(state) ?? FILES);
    assert.deepEqual(t.order.map((m) => [m, t.spans[m].depth]), rows, state);
  }
});

test("each import opens its module, leads to one closed earlier, or to one open around it", () => {
  for (const state of ["", ...ADDABLE]) {
    const graph = added(state) ?? FILES;
    const t = trace(graph);
    for (const l of t.looks) {
      const [a, b] = [t.spans[l.from], t.spans[l.to]];
      assert.ok(l.loop ? b.open <= a.open && a.close <= b.close : b.close <= l.after, `${state}: ${l.from} > ${l.to}`);
      if (l.loop) [...l.loop, l.to].slice(1).forEach((v, i) => assert.ok(graph[l.loop![i]].includes(v)));
    }
  }
});

test("bars move exactly when the new import leads to a module that opened after the file closed", () => {
  const { spans } = trace(FILES);
  for (const state of ADDABLE) {
    const [u, v] = state.split(">");
    assert.equal(moved(trace(added(state)!)).length > 0, spans[v].open > spans[u].close, state);
  }
});

test("the text's claims", () => {
  const web = trace(added("config>web")!);
  assert.deepEqual(web.order, ["auth", "web", "config", "log", "db", "app"]);
  assert.deepEqual(web.looks.filter((l) => l.loop).map((l) => `${l.from}>${l.to}`).sort(), ["auth>db", "web>log"]);
  const app = trace(added("config>app")!);
  assert.deepEqual(moved(app), []);
  assert.deepEqual(app.looks.filter((l) => l.loop).map((l) => `${l.from}>${l.to}`), ["config>app"]);
  assert.equal(ADDABLE.length, 23);
  // Moving nothing from db: only app and config opened before it closed.
  assert.deepEqual(ADDABLE.filter((s) => s.startsWith("db>") && !moved(trace(added(s)!)).length), ["db>app", "db>config"]);
});

test("nonsense from outside leaves the six files as they are", () => {
  for (const s of ["", "app", "app>app", "app>db", "x>y", "config>web>app>"]) assert.equal(added(s), null);
});

test("lines to closed modules run left and end under them", () => {
  for (const state of ["", ...ADDABLE]) {
    const html = linesHtml(trace(added(state) ?? FILES));
    assert.ok(!/(width|height):-|NaN|Infinity/.test(html), state);
  }
  assert.match(render(), /Closing order/);
});
