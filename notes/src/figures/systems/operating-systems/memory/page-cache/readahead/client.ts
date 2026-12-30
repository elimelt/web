import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { rowsHtml, sumHtml, trace } from "./render.ts";

define("page-cache-readahead", (root) => {
  const reads = part<HTMLInputElement>(root, "reads");
  const next = part<HTMLButtonElement>(root, "next");
  const marked = part<HTMLButtonElement>(root, "marked");
  let t = trace(reads.value);

  const draw = () => {
    t = trace(reads.value);
    // While a piece is half typed, the rows before it stay.
    part(root, "rows").innerHTML = rowsHtml(t);
    part(root, "sum").innerHTML = sumHtml(t);
    reads.setAttribute("aria-invalid", String(t.wrong !== undefined));
    next.disabled = t.next < 0 || t.wrong !== undefined || t.cut;
    marked.disabled = t.mark < 0 || t.wrong !== undefined || t.cut;
  };
  const add = (block: number) => {
    reads.value = `${reads.value.trim()} ${block}`.trim();
    draw();
  };
  enable(root);
  draw();
  reads.addEventListener("input", eachFrame(draw));
  next.addEventListener("click", () => add(t.next));
  marked.addEventListener("click", () => add(t.mark));
  part(root, "clear").addEventListener("click", () => {
    reads.value = "";
    draw();
    reads.focus();
  });
  return {
    apply(state) {
      reads.value = state;
      draw();
    },
  };
});
