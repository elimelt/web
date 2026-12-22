// How far one edit spreads in the AlsMatrix figure: for every empty cell of the
// matrix, set it to 1 and to 5, refit from the current solution, and count the
// other empty cells whose prediction moves by more than 0.25. Run from the repo:
//   node notes/content/ml/recommender-systems/recommender-systems-als-matrix/edit_spread.mjs > .../edit_spread.txt
import { load } from "../../../../quartz-site/plugins/mdx/test/load.mjs";
const m = await load("components/als-matrix/model.ts");
const r = await load("components/als-matrix/render.ts");
const R = r.DATA.ratings;
for (const lambda of [0.2, 0.5, 1, 2, 4, 8]) for (const biases of [true]) {
  const p = { lambda, biases };
  const base = m.fit(R, p);
  let tot = 0, cnt = 0, moved = 0;
  R.forEach((row, u) => row.forEach((x, i) => {
    if (x) return;
    for (const val of [1, 5]) {
      const R2 = R.map((rr) => [...rr]); R2[u][i] = val;
      const nx = m.fit(R2, p, base.F);
      const a = m.predictions(nx.F, p), b = m.predictions(base.F, p);
      a.forEach((rw, uu) => rw.forEach((y, ii) => { if (!R2[uu][ii]) { tot += Math.abs(y - b[uu][ii]); cnt++; if (Math.abs(y - b[uu][ii]) > 0.25) moved++; } }));
    }
  }));
  console.log(lambda, biases, "mean |change| of other empty cells", (tot / cnt).toFixed(3), "moved>0.25 per edit", (moved / 64).toFixed(2));
}
