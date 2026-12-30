// Browser side: each button makes one move and adds a row.
import { define, enable, part } from "#lib/figure.ts";
import { improve, inTurn, type Kind } from "../moves.ts";
import { short } from "../draw.ts";
import { OPEN, plotHtml, start, tableHtml, type Row } from "./render.ts";

define("lsq-turns", (root) => {
  let rows: Row[] = start(inTurn(0, OPEN));
  const say = part(root, "say");
  const usual = say.textContent!;

  const draw = () => {
    part(root, "plot").innerHTML = plotHtml(rows);
    part(root, "table").innerHTML = tableHtml(rows);
  };
  const move = (kind: Kind) => {
    const last = rows[rows.length - 1];
    const line = improve(last.line, kind);
    if (Math.abs(line.h - last.line.h) + Math.abs(line.s - last.line.s) < 1e-9) {
      say.textContent = kind === "height" ? `With slope ${short(line.s)}, ${short(line.h)} is already the best height.` : `With height ${short(line.h)}, ${short(line.s)} is already the best slope.`;
      return;
    }
    rows.push({ line, kind, n: last.n + 1 });
    say.textContent = usual;
    draw();
  };
  for (const kind of ["height", "slope"] as const) part(root, kind).addEventListener("click", () => move(kind));
  /** The line after this many moves. */
  const show = (moves: number) => {
    rows = start(inTurn(0, moves));
    say.textContent = usual;
    draw();
  };
  part(root, "again").addEventListener("click", () => show(0));
  enable(root);
  return { apply: (state) => show(Number(state)) };
});
