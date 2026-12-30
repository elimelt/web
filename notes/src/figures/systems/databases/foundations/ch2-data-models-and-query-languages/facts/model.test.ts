import assert from "node:assert/strict";
import { test } from "node:test";
import { reference, runSql } from "../reference.ts";
import { FACTS, QueryError, Store, ask, parse, type Fact } from "./model.ts";

const rows = (facts: Fact[], q: string) => ask(facts, q).rows.map((r) => r.values.join(" ")).sort();

test("the facts are the shop's rows, one value at a time", () => {
  const name = "replace(replace(lower(%), ' ', '_'), '-', '_')";
  const n = (c: string) => name.replace("%", c);
  const got = runSql([
    `SELECT username, 'in_group', group_name FROM users JOIN user_groups USING (user_id) JOIN groups USING (group_id)`,
    `SELECT 'order_' || order_id, 'placed_by', username FROM orders JOIN users USING (user_id)`,
    `SELECT 'order_' || order_id, 'total', total_cents || '' FROM orders`,
    `SELECT username, 'born_in', ${n("name")} FROM users JOIN places ON place_id = born_in`,
    `SELECT username, 'lives_in', ${n("name")} FROM users JOIN places ON place_id = lives_in`,
    `SELECT ${n("p.name")}, 'within', ${n("q.name")} FROM places p JOIN places q ON q.place_id = p.within`,
  ]).flat().map((r) => r.join(" ")).sort();
  assert.deepEqual(FACTS.map((f) => f.join(" ")).sort(), got);
});

test("answers the text relies on", () => {
  assert.deepEqual(rows(FACTS, "?who born_in/within* united_states\n?who lives_in/within* europe"), reference().printed.born_lives);
  assert.deepEqual(rows(FACTS, "?who in_group devops"), reference().printed.members);
  assert.deepEqual(rows(FACTS, "?place within* united_kingdom"), ["england", "kent", "london", "united_kingdom"]);
  assert.deepEqual(rows(FACTS, "martin ?relation ?value"), ["born_in boise", "in_group dba", "in_group devops", "lives_in montmartre"]);
  assert.deepEqual(rows(FACTS, "?what ?relation martin"), ["order_1 placed_by", "order_2 placed_by"]);
  const line: Fact[] = [...FACTS, ["martin", "manages", "priya"], ["priya", "manages", "tom"]];
  assert.deepEqual(rows(line, "martin manages+ ?who"), ["priya", "tom"]);
  const since: Fact[] = [...FACTS, ["m1", "user", "martin"], ["m1", "group", "devops"], ["m1", "since", "2024"]];
  assert.deepEqual(rows(since, "?m user martin\n?m group ?g\n?m since ?year"), ["m1 devops 2024"]);
});

// An evaluator with nothing in common but the meaning: build the set of pairs each path relates, then try every word for every variable.
function brute(facts: Fact[], q: string): string[] {
  const words = [...new Set(facts.flatMap(([s, , o]) => [s, o]))];
  const pats = parse(q);
  for (const p of pats) for (const w of [p.s, p.o]) if (!w.startsWith("?") && !words.includes(w)) words.push(w);
  const n = words.length;
  const id = () => words.map((_, i) => words.map((_, j) => i === j));
  const mul = (a: boolean[][], b: boolean[][]) => a.map((r) => words.map((_, j) => r.some((x, k) => x && b[k][j])));
  const or = (a: boolean[][], b: boolean[][]) => a.map((r, i) => r.map((x, j) => x || b[i][j]));
  const pairs = pats.map((p) => {
    let m = id();
    for (const st of p.path as { name: string; back: boolean; times: string }[]) {
      const one = words.map((a) => words.map((b) => facts.some((f) => f[1] === st.name && (st.back ? f[0] === b && f[2] === a : f[0] === a && f[2] === b))));
      let r = one;
      if (st.times === "?" ) r = or(one, id());
      if (st.times === "*" || st.times === "+") {
        for (let i = 0; i < n; i++) r = or(r, mul(r, one));
        if (st.times === "*") r = or(r, id());
      }
      m = mul(m, r);
    }
    return m;
  });
  const vars = [...new Set(pats.flatMap((p) => [p.s, p.o]).filter((w) => w.startsWith("?")))];
  const found: string[] = [];
  const go = (vals: number[]) => {
    if (vals.length < vars.length) return words.forEach((_, i) => go([...vals, i]));
    const at = (w: string) => (w.startsWith("?") ? vals[vars.indexOf(w)] : words.indexOf(w));
    if (pats.every((p, i) => pairs[i][at(p.s)][at(p.o)])) found.push(vals.map((v) => words[v]).join(" "));
  };
  go([]);
  return found.sort();
}

test("300 random queries on random facts with cycles agree with trying every word", () => {
  let s = 5;
  const r = (k: number) => (s = (s * 48271) % 2147483647) % k;
  const w = () => "abcdef"[r(6)];
  const term = () => (r(2) ? `?${"xy"[r(2)]}` : w());
  const step = () => `${r(4) ? "" : "^"}${"pq"[r(2)]}${["", "*", "+", "?"][r(4)]}`;
  for (let t = 0; t < 300; t++) {
    const facts = [...new Set(Array.from({ length: 8 }, () => `${w()} ${"pq"[r(2)]} ${w()}`))].map((f) => f.split(" ") as Fact);
    const q = Array.from({ length: 1 + r(2) }, () => `${term()} ${Array.from({ length: 1 + r(2) }, step).join("/")} ${term()}`).join("\n");
    // Words outside the facts can still match themselves through a path of length zero, but only when written in the query.
    const known = new Set(facts.flatMap(([a, , b]) => [a, b]));
    if (parse(q).some((p) => [p.s, p.o].some((x) => !x.startsWith("?") && !known.has(x)))) continue;
    assert.deepEqual(rows(facts, q), brute(facts, q), `${JSON.stringify(facts)}\n${q}`);
  }
});

test("the Cypher on the page, read as paths over the facts, finds whom the SQL finds", () => {
  const { cypher, printed } = reference();
  const clause = /MATCH \((\w+)\)-\[:(\w+)\]->\(\)\s+-\[:(\w+)\*0\.\.\]->\(\{name: '([^']+)'\}\)\s*/g;
  assert.equal(cypher.replace(clause, "").trim(), "RETURN who.username");
  const lines = [...cypher.matchAll(clause)].map(([, who, first, then, name]) => `?${who} ${first}/${then}* ${name.replace(" ", "_")}`.toLowerCase());
  assert.equal(lines.length, 2);
  assert.deepEqual(rows(FACTS, lines.join("\n")), printed.born_lives);
});

test("bad and heavy input is answered in words", () => {
  for (const q of ["", "a b", "?x (p|q) ?y", "?x p** ?y", Array(9).fill("?a ?b ?c").join("\n")]) assert.throws(() => ask(FACTS, q), QueryError);
  assert.throws(() => ask(FACTS, "?a ?b ?c\n?d ?e ?f\n?g ?h ?i\n?j ?k ?l\n?m ?n nothing"), QueryError);
  assert.ok(ask(FACTS, "?a ?b ?c\n?d ?e ?f").capped);
  assert.equal(ask([], "?a p* ?b").rows.length, 0);
});

test("the facts named for an answer are enough to give it", () => {
  const a = ask(FACTS, "?who born_in/within* united_states\n?who lives_in/within* europe");
  for (const r of a.rows) assert.ok(ask(r.used.map((i) => FACTS[i]), "?who born_in/within* united_states\n?who lives_in/within* europe").rows.some((x) => x.values[0] === r.values[0]));
});

test("the text: the store goes down from the United States, then up from each person born there", () => {
  const starts: string[] = [];
  const follow = Store.prototype.follow;
  Store.prototype.follow = function (from, path) {
    starts.push(from);
    return follow.call(this, from, path);
  };
  try {
    ask(FACTS, "?who born_in/within* united_states\n?who lives_in/within* europe");
  } finally {
    Store.prototype.follow = follow;
  }
  assert.equal(starts[0], "united_states");
  assert.deepEqual(starts.slice(1).sort(), ["martin", "priya"]);
});
