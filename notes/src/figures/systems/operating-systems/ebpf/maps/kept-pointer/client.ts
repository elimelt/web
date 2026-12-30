import { define, enable, part } from "#lib/figure.ts";
import { LONGEST, run } from "./model.ts";
import { fullText, says, START, traceHtml } from "./render.ts";

define("maps-kept-pointer", (root) => {
  let script = [...START];
  const trace = part(root, "trace");
  const undo = part<HTMLButtonElement>(root, "undo");
  const status = part(root, "full");
  const draw = (speak = true) => {
    const rows = run(script);
    trace.innerHTML = traceHtml(rows);
    const last = rows.at(-1)!;
    status.innerHTML = speak ? `<span class="mp-hidden">The pointer reads ${last.reads}, ${says(last)}. </span>${fullText(script.length)}` : "";
    // aria-disabled, so that the button under a finger or the focus stays there.
    for (const b of root.querySelectorAll<HTMLElement>("[data-key]")) b.setAttribute("aria-disabled", String(script.length >= LONGEST));
    undo.setAttribute("aria-disabled", String(!script.length));
  };
  enable(root);
  draw(false);
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("button");
    if (!b || b.getAttribute("aria-disabled") === "true") return;
    script = b === undo ? script.slice(0, -1) : [...script, Number(b.dataset.key)];
    draw();
  });
  return {
    /** The keys to update, in order: "12" or "" for none. */
    apply(state) {
      script = [...state].map(Number);
      draw();
    },
  };
});
