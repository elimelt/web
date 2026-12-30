// Browser side: pressing a joint multiplies its two matrices; a finished chain
// joins the list of orders, and the matrices come back for the next.
import { define, part } from "#lib/figure.ts";
import { CHAINS, blocks, join, orders } from "./model.ts";
import { chainHtml, noteHtml, runsHtml } from "./render.ts";

define("chain-order", (root) => {
  const chain = CHAINS[root.dataset.chain!];
  const all = orders(chain.sizes);
  const start = blocks(chain.sizes);
  const tried = new Set(chain.tried);
  const again = part<HTMLButtonElement>(root, "again");
  let row = start;
  let spent: number[] = [];
  let latest: string | undefined;

  const draw = () => {
    part(root, "chain").innerHTML = chainHtml(chain, row, true);
    part(root, "runs").innerHTML = runsHtml(chain, all.filter((r) => tried.has(r.order)), latest);
    const done = row.length === 1;
    part(root, "note").textContent = done ? `${spent.reduce((s, c) => s + c, 0).toLocaleString("en-US")} multiplications. ${noteHtml(chain, [], tried.size)}` : noteHtml(chain, spent, tried.size);
    again.hidden = !spent.length;
    again.textContent = done ? "Multiply in another order" : "Start over";
  };
  const finish = () => {
    latest = row[0].name;
    tried.add(latest);
  };

  part(root, "chain").addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-joint]");
    if (!b) return;
    const i = Number(b.dataset.joint);
    const next = join(row, i);
    row = next.row;
    spent = [...spent, next.cost];
    if (row.length === 1) finish();
    draw();
    // The pressed button is gone; keep the keyboard where the reader was.
    (root.querySelector<HTMLElement>(`[data-joint="${Math.min(i, row.length - 2)}"]`) ?? again).focus();
  });
  again.addEventListener("click", () => {
    row = start;
    spent = [];
    draw();
    root.querySelector<HTMLElement>("[data-joint]")?.focus();
  });
  draw();
  return {
    /** An order such as "(AB)(CD)", worked to the end. */
    apply(state) {
      const run = all.find((r) => r.order === state);
      if (!run) return;
      row = [{ name: run.order, rows: chain.sizes[0], cols: chain.sizes.at(-1)! }];
      spent = run.steps;
      finish();
      draw();
    },
  };
});
