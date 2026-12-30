// Browser side: the two `if` lines of the listing get a button that strikes
// them out, and the chart is redrawn by the loop that is left.

import { define, enable, part } from "#lib/figure.ts";
import { nameOf, type Rule } from "./model.ts";
import { SEATS, chartHtml } from "./render.ts";

define("seat-map", (root) => {
  const lines = [...root.querySelectorAll<HTMLElement>(".line")];
  // The indent comes out of the first word, so a struck line is struck from its `if`.
  for (const l of lines) {
    const first = l.firstElementChild;
    const indent = /^ */.exec(first?.textContent ?? "")![0];
    if (!first || !indent) continue;
    first.textContent = first.textContent!.slice(indent.length);
    const space = document.createElement("span");
    space.className = "sm-in";
    space.textContent = indent;
    l.prepend(space);
  }
  const chart = part(root, "chart");
  const rule: Rule = { join: false, leave: false };
  let seats = 64;

  // An `if`, and the lines under it, which move left when it goes.
  const cut = (text: string, key: keyof Rule) => {
    const at = lines.findIndex((l) => l.textContent!.includes(text));
    const deep = (l: HTMLElement) => /^ */.exec(l.textContent!)![0].length;
    const under: HTMLElement[] = [];
    for (let i = at + 1; i < lines.length && deep(lines[i]) > deep(lines[at]); i++) under.push(lines[i]);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "sm-cut";
    button.addEventListener("click", () => {
      rule[key] = !rule[key];
      draw();
    });
    lines[at].classList.add("sm-if");
    lines[at].append(button);
    return () => {
      lines[at].classList.toggle("sm-gone", rule[key]);
      for (const l of under) l.classList.toggle("sm-left", rule[key]);
      button.textContent = rule[key] ? "restore" : "delete";
      button.setAttribute("aria-label", `${rule[key] ? "Restore" : "Delete"} the line ${text}`);
    };
  };
  const marks = [cut("if not batch:", "join"), cut("if all(", "leave")];

  const draw = () => {
    for (const mark of marks) mark();
    chart.innerHTML = chartHtml(rule, seats);
    for (const r of root.querySelectorAll<HTMLInputElement>("[name=seats]")) r.checked = Number(r.value) === seats;
  };

  enable(root);
  root.addEventListener("change", (event) => {
    seats = Number((event.target as HTMLInputElement).value);
    draw();
  });
  draw();
  return {
    /** "64 both": the number of seats, then the lines deleted, by replay.py's names. */
    apply(state) {
      const [n, name] = state.split(" ");
      seats = SEATS.find((s) => s === Number(n)) ?? 64;
      for (const join of [false, true]) for (const leave of [false, true]) if (nameOf({ join, leave }) === name) Object.assign(rule, { join, leave });
      draw();
    },
  };
});
