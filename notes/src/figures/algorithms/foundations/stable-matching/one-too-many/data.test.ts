import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };

test("the figure draws what the script recorded", () => {
  const file = new URL("../../../../../../content/algorithms/foundations/stable-matching-experiments/one_too_many_100.json", import.meta.url);
  const { rows } = JSON.parse(readFileSync(file, "utf8")) as { rows: Record<string, number>[] };
  assert.deepEqual(data, rows.map((r) => ({ at: r.students, companies: r.company_if_companies_ask, students: r.company_if_students_ask })));
});
