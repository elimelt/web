import { define, enable, part } from "#lib/figure.ts";
import { solve } from "./model.ts";
import { messageFor, outHtml } from "./render.ts";

define("recurrence-solver", (root) => {
  const line = part<HTMLInputElement>(root, "line");
  const out = part(root, "out");
  const rows = [...root.querySelectorAll<HTMLButtonElement>("td button")];
  const draw = () => {
    for (const b of rows) b.setAttribute("aria-pressed", String(b.value === line.value.trim()));
    const message = messageFor(line.value);
    root.classList.toggle("rc-unread", !!message);
    // While a line is half typed, the last answer stays, dimmed.
    if (message) part(root, "out").querySelector(".rc-why")!.innerHTML = message;
    else out.innerHTML = outHtml(solve(line.value));
  };
  const set = (text: string) => {
    line.value = text;
    draw();
  };
  for (const b of rows)
    b.addEventListener("click", () => {
      set(b.value);
      line.parentElement!.scrollIntoView({ block: "nearest" });
    });
  line.addEventListener("input", draw);
  enable(root);
  return { apply: set, target: () => line.parentElement };
});
