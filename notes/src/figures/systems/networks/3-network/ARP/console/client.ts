// Browser side of the console: runs a typed or picked line on the four hosts
// and redraws the tables and the transcript. A phrase in the text may run a
// line through <Try on="arp" do="...">.

import { define, enable, part } from "#lib/figure.ts";
import { DEFAULT, exec, logHtml, start, tablesHtml, type Line } from "./render.ts";
import { Segment } from "./model.ts";

define("arp-console", (root) => {
  const form = root.querySelector<HTMLFormElement>("form")!;
  const input = part<HTMLInputElement>(root, "cmd");
  const script = root.dataset.script ?? DEFAULT;
  let seg: Segment;
  let lines: Line[];
  const history: string[] = [];
  let back = 0;

  const draw = () => {
    part(root, "tables").innerHTML = tablesHtml(seg);
    const log = part(root, "log");
    log.innerHTML = logHtml(lines);
    log.scrollTop = log.scrollHeight;
  };
  const reset = () => {
    const s = start(script);
    seg = s.seg;
    lines = s.lines;
  };
  const run = (text: string) => {
    if (!text.trim()) return;
    exec(seg, lines, text);
    history.push(text.trim());
    back = 0;
    draw();
  };

  reset();
  draw();
  enable(root);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    run(input.value);
    input.value = "";
  });
  root.addEventListener("click", (event) => {
    const b = (event.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.dataset.cmd) run(b.dataset.cmd);
    else if (b.name === "reset") {
      reset();
      draw();
    }
  });
  // Up and down walk the history, as in a shell.
  input.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    if (!history.length) return;
    event.preventDefault();
    back = Math.max(0, Math.min(history.length, back + (event.key === "ArrowUp" ? 1 : -1)));
    input.value = back ? history[history.length - back] : "";
  });

  return {
    apply(state) {
      // A <Try> gives a whole script from the start, so the reader sees the same thing each time.
      reset();
      for (const cmd of state.split(/[;\n]/).map((s) => s.trim()).filter(Boolean)) run(cmd);
    },
    target: () => part(root, "tables"),
  };
});
