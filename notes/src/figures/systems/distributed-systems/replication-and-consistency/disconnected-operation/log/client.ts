import { define, enable, part } from "#lib/figure.ts";
import { linesHtml, sumHtml } from "./render.ts";
import { LONGEST, play, TRIP } from "./shell.ts";

define("disconnected-log", (root) => {
  let texts = [...TRIP];
  const input = part<HTMLInputElement>(root, "cmd");
  const lines = part(root, "lines");
  const run = part<HTMLButtonElement>(root, "run");
  const draw = () => {
    const s = play(texts);
    lines.innerHTML = linesHtml(s);
    part(root, "sum").innerHTML = sumHtml(s);
    enable(root);
    run.disabled = input.disabled = texts.length >= LONGEST;
    input.placeholder = texts.length >= LONGEST ? "take a command out first" : "rm plan.txt";
  };
  root.querySelector("form")!.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = input.value.trim().replace(/\s+/g, " ");
    if (!text || texts.length >= LONGEST) return;
    texts.push(text);
    input.value = "";
    draw();
  });
  lines.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("[data-line]");
    if (!b) return;
    const at = Number(b.dataset.line);
    texts.splice(at, 1);
    draw();
    const next = lines.querySelectorAll<HTMLElement>("[data-line]");
    (next[Math.min(at, next.length - 1)] ?? input).focus();
  });
  draw();
  return {
    /** "+a; b" adds commands to the trip, "a; b" replaces it. */
    apply: (state) => {
      const add = state.startsWith("+");
      const cmds = state.replace(/^\+/, "").split(";").map((c) => c.trim()).filter(Boolean);
      texts = add ? [...TRIP, ...cmds] : cmds;
      draw();
    },
    // The top, so that the commands and the log are on the screen, not only the sum.
    target: () => root.querySelector(".dl-have"),
  };
});
