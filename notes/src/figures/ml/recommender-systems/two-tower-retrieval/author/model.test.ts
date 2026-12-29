import assert from "node:assert/strict";
import { test } from "node:test";
import { BOOKS, READERS, bookVector, product } from "./model.ts";

test("the product is 1 exactly where the reader has liked the book's author", () => {
  for (const u of READERS) for (const [, a] of BOOKS) assert.equal(product(u, bookVector(a)), u[a]);
});
