import assert from "node:assert/strict";
import { test } from "node:test";
import { again, ask, board, current, finished, look, placed, put, reordered, start, take, type Game } from "./game.ts";
import { ARRIVAL, HUGE, PODS, RECORDED, decide, fits, use, NODES, victims, before, free } from "./model.ts";
import { chips, nodeHtml, nodeLabel, render, statusHtml } from "./render.ts";

const at = (name: string) => PODS.findIndex((p) => p.name === name);
const clean = (html: string) => assert.doesNotMatch(html, /undefined|NaN|null/);

test("following the scheduler leaves the same pod waiting, and says so", () => {
  let g = start();
  for (const name of RECORDED.LeastAllocated) if (name) g = put(g, name);
  assert.deepEqual(g.mine.arrive, RECORDED.LeastAllocated);
  assert.ok(finished(g));
  assert.match(statusHtml(g), /placed 13 of 14.*huge-1 fits on no node, although 24 CPUs.*also left it waiting/);
  assert.equal(placed(again(g).mine.arrive), 0);
});

test("one at a time, all 14 can be placed by keeping large-b", () => {
  let g = start();
  const home: Record<string, string> = { "big-1": "spot-c", "ml-1": "highmem-c", "gpu-1": "gpu-a", "huge-1": "large-b" };
  while (current(g) !== null) {
    const i = current(g)!;
    const name = home[PODS[i].name] ?? fits(PODS[i], board(g)).filter((n) => !["large-b", "spot-c"].includes(n.name))[0].name;
    g = put(g, name);
    clean(statusHtml(g));
  }
  assert.equal(placed(g.mine.arrive), 14);
  assert.match(statusHtml(g), /All 14 placed/);
});

test("a refusal changes nothing but the message", () => {
  const g = put(start(), "cordoned-b");
  assert.equal(placed(g.mine.arrive), 0);
  assert.match(statusHtml(g), /cordoned/);
  assert.match(statusHtml(put(g, "gpu-a")), /taint/);
});

test("pods that haven't arrived are hidden; with all in view a pod can be taken back", () => {
  const g = start();
  assert.equal(chips(g).filter((c) => c.html.includes("?")).length, 13);
  let h: Game = take(look(g, "all"), HUGE);
  h = put(h, "large-b");
  assert.equal(h.mine.all[HUGE], "large-b");
  h = take(h, HUGE);
  assert.equal(h.mine.all[HUGE], undefined);
  assert.equal(h.held, HUGE);
  assert.equal(take(h, HUGE).held, null);
  assert.equal(put(look(g, "all"), "large-b").mine.all.filter(Boolean).length, 0);
});

test("random play never overfills a node, and every state can be drawn", () => {
  let seed = 7;
  const pick = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let k = 0; k < 200; k++) {
    let g = k % 2 ? start() : look(start(), "all");
    for (let move = 0; move < 60 && !finished(g); move++) {
      if (g.view === "all" && g.held === null) g = take(g, pick(14));
      g = put(g, NODES[pick(8)].name);
      for (const n of NODES) {
        const u = use(n.name, board(g));
        assert.ok(u.cpu <= n.cpu && u.mem <= n.mem);
        clean(nodeHtml(g, n) + nodeLabel(g, n));
      }
      clean(statusHtml(g) + chips(g).map((c) => c.html + c.label).join());
    }
  }
});

test("every moment of every replay can be drawn, and says where it comes from", () => {
  for (const replay of [undefined, reordered("LeastAllocated", 6), reordered("LeastAllocated", 7)])
    for (const view of ["least", "most"] as const)
      for (const step of [null, ...ARRIVAL]) {
        const g = { ...look(start(), view, replay), step };
        clean(statusHtml(g) + NODES.map((n) => nodeHtml(g, n)).join() + chips(g).map((c) => c.html).join());
        assert.match(statusHtml(g), replay ? /Computed, not recorded/ : /Recorded run/);
      }
  assert.match(render(), /13 of 14/);
  // The page opens on the recorded spreading run.
  assert.match(render(), /value="least" checked/);
});

test("the sentences beside the figure", () => {
  const web = decide(PODS[0], [], "LeastAllocated");
  assert.deepEqual(web.feasible.length, 6);
  assert.deepEqual([web.marks["small-a"], web.marks["large-b"]].map((m) => [m.room, m.balance, m.total]), [[90, 73, 463], [72, 74, 446]]);
  assert.deepEqual([web.marks["spot-c"].room, web.marks["spot-c"].total], [94, 168]);
  assert.equal(Math.max(...Object.values(web.marks).map((m) => m.room)), 94);
  const batch = decide(PODS[at("batch-1")], before(RECORDED.LeastAllocated, ARRIVAL, at("batch-1")), "LeastAllocated");
  assert.deepEqual([batch.marks["large-b"].total, batch.marks["highmem-c"].total], [432, 428]);
  assert.equal(RECORDED.MostAllocated.filter((n) => n === "highmem-c").length, 8);
  // After the eviction, both evicted pods have somewhere to go.
  const now = before(RECORDED.LeastAllocated, ARRIVAL, HUGE);
  for (const i of victims(PODS[HUGE], "large-b", now)!) now[i] = undefined;
  now[HUGE] = "large-b";
  assert.deepEqual(fits(PODS[at("big-1")], now).map((n) => n.name), ["spot-c"]);
  now[at("big-1")] = "spot-c";
  assert.ok(fits(PODS[at("batch-1")], now).length > 0);
  assert.equal(free("large-b", now).cpu, 500);
});

test("a replay's step reads out any marked node, and only those", () => {
  const web = { ...look(start(), "least"), step: 0 };
  assert.match(statusHtml(web), /small-a: 463 = taints 300 \+ room 90 \+ balance 73\. Next is large-b: 446/);
  assert.match(statusHtml(ask(web, "spot-c")), /Behind it is spot-c: 168 = taints 0 \+ room 94 \+ balance 74/);
  assert.equal(ask(web, "gpu-a"), web);
  assert.equal(ask(ask(web, "spot-c"), "spot-c").asked, null);
  assert.match(statusHtml(ask(web, "small-a")), /Next is large-b/);
  assert.equal(ask(look(start(), "least"), "spot-c").asked, null);
  for (const view of ["least", "most"] as const)
    for (const step of ARRIVAL) for (const n of NODES) clean(statusHtml(ask({ ...look(start(), view), step }, n.name)));
});
