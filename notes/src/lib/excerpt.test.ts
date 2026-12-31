import assert from "node:assert/strict";
import test from "node:test";
import { excerpt, folds } from "./excerpt.ts";

const file = `//@ from a/b v1 src/x.c Apache-2.0/MIT
//@ lines 10-16
int f(void)
{
//@ fold 12-13 Set up
	a();
	b();
//@ end
//@ cut 14-14 Trace
	return 0;
}
//@ lines 30-31
//@ drop 30-30 comments
int g;
`;

test("reads the code and the marks apart", () => {
  const e = excerpt(file);
  assert.equal(e.code, "int f(void)\n{\n\ta();\n\tb();\n\treturn 0;\n}\nint g;");
  assert.deepEqual(e.parts.map((p) => [p.kind, p.at, p.size]), [["fold", 2, 2], ["cut", 4, 0], ["gap", 6, 0]]);
  assert.equal(e.license, "Apache-2.0 or MIT");
  assert.equal(e.places[1].url, "https://github.com/a/b/blob/v1/src/x.c#L30-L31");
  assert.deepEqual(e.dropped, ["comments"]);
});

test("puts every line back once, folded ones in <details>", () => {
  const e = excerpt(file);
  const lines = e.code.split("\n").map((value) => ({ type: "element", tagName: "span", properties: {}, children: [{ type: "text", value }] }));
  const code = { type: "element", tagName: "code", properties: {}, children: lines as never[] };
  folds(e).code(code as never);
  const all: string[] = [];
  const walk = (n: { tagName?: string; value?: string; children?: never[] }, inside: string) => {
    if (n.value?.trim()) all.push(inside + n.value.trim());
    const here = n.tagName === "summary" ? "label: " : n.tagName === "div" ? "in: " : inside;
    for (const c of n.children ?? []) walk(c, here);
  };
  walk(code as never, "");
  assert.deepEqual(all, ["int f(void)", "{", "label: Set up (2 lines)", "in: a();", "in: b();", "Trace (", "1 line", ")", "return 0;", "}", "int g;"]);
});
