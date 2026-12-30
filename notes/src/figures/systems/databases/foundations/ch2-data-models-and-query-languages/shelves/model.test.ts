import assert from "node:assert/strict";
import { test } from "node:test";
import { reference } from "../reference.ts";
import { ORDERS, TASKS, USERS, GROUPS, arrange } from "./model.ts";

const ref = reference();

test("records touched agree with rows SQLite returns, for every task and arrangement", () => {
  for (const orders of ["inside", "apart"] as const)
    for (const groups of ["inside", "apart"] as const)
      for (const { id: task } of TASKS) assert.equal(arrange({ orders, groups, task }).touched, ref.shelves[`${orders} ${groups}`][task], `${orders} ${groups} ${task}`);
});

test("the figure's data is the shop's", () => {
  const docs = USERS.map((u) => ({
    username: u.name,
    orders: ORDERS.filter((o) => o.user === u.id).map((o) => ({ order_id: o.id, total_cents: o.cents })),
    groups: u.groups.map((g) => ({ group_id: g, group_name: GROUPS[g - 1].name })),
  }));
  assert.deepEqual(docs, ref.documents);
});

test("the queries the page prints return what it says", () => {
  assert.deepEqual(ref.printed.members, ["martin", "priya"]);
  assert.deepEqual(ref.printed.members_documents, ["martin", "priya"]);
  assert.deepEqual(ref.printed.born_lives, ["martin", "priya"]);
  assert.deepEqual(ref.printed.typo, ["0", "error: no such column: user_name"]);
  assert.deepEqual(ref.printed.typo_printed, ref.printed.typo);
});
