// What Automerge and Yjs make of the packing list in the note: two people each
// add three lines above "water" while apart, from the heading down or from the
// last line up, one keystroke at a time.
//
//   npm i yjs@13.6.33 @automerge/automerge@3.5.0 && node lines.mjs > lines-results.json
import * as Am from "@automerge/automerge";
import * as Y from "yjs";
import { BELOW, BLOCK, keys } from "../../../../../src/figures/systems/distributed-systems/replication-and-consistency/crdts/Lines/model.ts";

const base = `${BELOW}\n`;
const lines = (t) => t.replace(/\n$/, "").split("\n");

function automerge(a, b) {
  let o = Am.from({ t: "" }, { actor: "ff" });
  [...base].forEach((c, i) => (o = Am.change(o, (d) => Am.splice(d, ["t"], i, 0, c))));
  const type = (actor, steps) => steps.reduce((d, s) => Am.change(d, (x) => Am.splice(x, ["t"], s.ins, 0, s.ch)), Am.clone(o, { actor }));
  const x = type("0a", a), y = type("0b", b);
  const one = Am.merge(Am.clone(x), y).t, two = Am.merge(Am.clone(y), x).t;
  if (one !== two) throw new Error("copies differ");
  return lines(one);
}
function yjs(a, b) {
  const o = new Y.Doc();
  o.getText("t").insert(0, base);
  const type = (id, steps) => {
    const d = new Y.Doc();
    d.clientID = id;
    Y.applyUpdate(d, Y.encodeStateAsUpdate(o));
    for (const s of steps) d.getText("t").insert(s.ins, s.ch);
    return d;
  };
  const x = type(1, a), y = type(2, b);
  Y.applyUpdate(x, Y.encodeStateAsUpdate(y));
  Y.applyUpdate(y, Y.encodeStateAsUpdate(x));
  if (`${x.getText("t")}` !== `${y.getText("t")}`) throw new Error("copies differ");
  return lines(`${x.getText("t")}`);
}

const results = {};
for (const Iris of ["up", "down"]) for (const Omar of ["up", "down"]) {
  const a = keys(BLOCK.Iris, Iris), b = keys(BLOCK.Omar, Omar);
  results[`automerge ${Iris} ${Omar}`] = automerge(a, b);
  results[`yjs ${Iris} ${Omar}`] = yjs(a, b);
}
console.log(JSON.stringify({ automerge: "3.5.0", yjs: "13.6.33", results }, null, 1));
