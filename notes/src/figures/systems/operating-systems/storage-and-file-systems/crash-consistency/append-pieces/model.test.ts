import assert from "node:assert/strict";
import { test } from "node:test";
import { PIECES, result } from "./model.ts";

test("32 combinations follow the rule the text gives", () => {
  let hidden = 0;
  for (let m = 0; m < 32; m++) {
    const [text, inode, bitmap, group] = PIECES.map((_, i) => !!((m >> i) & 1));
    const r = result(PIECES.map((_, i) => !!((m >> i) & 1)));
    assert.equal(r.config, inode ? `O4096 ${text ? "N" : "S"}4096` : "O4096");
    // e2fsck is content exactly when the three records of the block agree; it never looks at the text
    assert.equal(r.fsck.length === 0, inode === bitmap && bitmap === group);
    if (inode && !text && !r.fsck.length) hidden++;
  }
  assert.equal(hidden, 2);
});
