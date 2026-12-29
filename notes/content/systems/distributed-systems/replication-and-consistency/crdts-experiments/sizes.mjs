// What four recorded editing sessions take up when saved, and how their text was
// inserted. Sizes only, so it can run beside other work; replay.mjs has the times.
// Yjs has two formats: encodeStateAsUpdate (V1) and the compact encodeStateAsUpdateV2.
//
//   npm install && sh fetch-traces.sh && node sizes.mjs [folder] > sizes-results.json
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import * as A from "@automerge/automerge";
import * as Y from "yjs";

const folder = process.argv[2] ?? "traces";
const results = {};
for (const name of ["sveltecomponent", "rustcode", "seph-blog1", "automerge-paper"]) {
  const { txns, endContent } = JSON.parse(gunzipSync(readFileSync(`${folder}/${name}.json.gz`)).toString("utf8"));
  const patches = txns.flatMap((t) => t.patches);
  const inserted = patches.reduce((n, p) => n + p[2].length, 0);
  const share = (keep) => +(patches.reduce((n, p) => n + (keep(p[2].length) ? p[2].length : 0), 0) / inserted).toFixed(3);

  const doc = new Y.Doc();
  const text = doc.getText("t");
  let am = A.from({ t: "" });
  for (const t of txns) {
    doc.transact(() => {
      for (const [at, del, ins] of t.patches) {
        if (del) text.delete(at, del);
        if (ins) text.insert(at, ins);
      }
    });
    am = A.change(am, (d) => {
      for (const [at, del, ins] of t.patches) A.splice(d, ["t"], at, del, ins);
    });
  }
  if (`${text}` !== endContent || am.t !== endContent) throw new Error(`${name}: wrong text`);
  results[name] = {
    inserted,
    left: endContent.length,
    deleted: +(1 - endContent.length / inserted).toFixed(3),
    insertedOneAtATime: share((n) => n === 1),
    insertedIn20OrMore: share((n) => n >= 20),
    yjsV1: Y.encodeStateAsUpdate(doc).length,
    yjsV2: Y.encodeStateAsUpdateV2(doc).length,
    automerge: A.save(am).length,
  };
}
console.log(JSON.stringify({ yjs: "13.6.33", automerge: "3.5.0", results }, null, 1));
