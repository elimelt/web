import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FILES, PAIRS } from "./pairs.ts";

const lines = (file: string) => readFileSync(new URL(`../../../../../../content/ml/gpu-programming/${file}`, import.meta.url), "utf8").split("\n");

test("each pair shows the lines it is meant to", () => {
  const [py, cu] = [lines(FILES.triton), lines(FILES.cuda)];
  const text = (all: string[], [from, to]: [number, number]) => all.slice(from - 1, to).join("\n");
  const expected: [RegExp, RegExp][] = [
    [/^@triton\.jit\ndef add_kernel\(.*:$/, /^__global__ void addition\(\n[^{]*\{$/],
    [/^ +block = .*program_id.*\n +i = .*arange.*$/, /^ +int i = blockIdx.*;$/],
    [/^ +mask = i < n$/, /^ +if \(i < n\)$/],
    [/^ +x = tl\.load.*\n +y = tl\.load.*\n +tl\.store.*$/, /^ +c\[i\] = a\[i\] \+ b\[i\];$/],
    [/^ +grid = .*\n +add_kernel\[grid\]\([^)]*\)$/, /^ +dim3 grid.*\n +dim3 block.*\n +addition<<<.*;$/],
  ];
  assert.equal(PAIRS.length, expected.length);
  PAIRS.forEach((p, i) => {
    assert.match(text(py, p.triton), expected[i][0]);
    assert.match(text(cu, p.cuda), expected[i][1]);
  });
});
