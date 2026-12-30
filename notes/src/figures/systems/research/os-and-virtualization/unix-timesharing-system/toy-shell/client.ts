// Browser side: an edit compiles the shell and runs the session again, and a
// line typed in the terminal is added to the session. The machine stops
// itself after 400,000 steps, so a loop that never ends can't hold the page.

import { define, part } from "#lib/figure.ts";
import { build, can, play } from "./model.ts";
import { calls, gutter, note, paint, screen, START, tape, tries } from "./render.ts";
import { VERSIONS } from "./versions.ts";

const MOST_LINES = 25;

define("toy-shell", (root) => {
  const code = part<HTMLTextAreaElement>(root, "source");
  const input = part<HTMLInputElement>(root, "line");
  const said = part(root, "said");
  const view = part(root, "screen");
  let lines = [...START.lines];
  let checked = START.source;
  let own = "";
  let pause = 0;

  const ours = (s: string): boolean => Object.values(VERSIONS).includes(s);
  const button = (words: string, act: () => void): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = words;
    b.addEventListener("click", act);
    return b;
  };

  const run = (): void => {
    const b = build(code.value);
    root.classList.toggle("ts-stale", !!b.error);
    said.textContent = b.error ? `Line ${b.error.line}: ${b.error.message}.` : "";
    if (!b.prog) {
      part(root, "gutter").innerHTML = gutter(code.value, null, b.error.line);
      return;
    }
    const s = play(b.prog, lines);
    part(root, "gutter").innerHTML = gutter(code.value, s);
    part(root, "last").textContent = s.last || "an empty line";
    const { text, prompt } = screen(s);
    view.textContent = text;
    view.scrollTop = view.scrollHeight;
    part(root, "prompt").hidden = !prompt;
    part(root, "note").textContent = note(s);
    part(root, "calls").innerHTML = calls(s);
    part(root, "tape").innerHTML = tape(s.tape);
    if (checked !== code.value) {
      checked = code.value;
      const box = part(root, "tries");
      const had = [...box.children].indexOf(document.activeElement as HTMLElement);
      box.innerHTML = tries(can(b.prog));
      if (had >= 0) (box.children[had] as HTMLElement).focus({ preventScroll: true });
    }
  };

  const draw = (): void => {
    part(root, "paint").innerHTML = paint(code.value);
    code.rows = code.value.split("\n").length;
    const back: HTMLElement[] = [];
    if (code.value !== VERSIONS.plain) back.push(button("Show the 21-line shell", () => set(VERSIONS.plain)));
    if (own && own !== code.value) back.push(button("Back to your version", () => set(own)));
    part(root, "back").replaceChildren(...back);
  };
  // What the text puts in the editor replaces what the reader wrote, so keep that.
  const set = (source: string): void => {
    if (!ours(code.value)) own = code.value;
    code.value = source;
    draw();
    run();
  };
  const type = (line: string): void => {
    lines = [...lines, line].slice(-MOST_LINES);
    run();
  };

  code.addEventListener("input", () => {
    draw();
    // Rows for new lines at once, their marks when the reader stops typing.
    part(root, "gutter").innerHTML = gutter(code.value, null);
    clearTimeout(pause);
    pause = window.setTimeout(run, 300);
  });
  part(root, "form").addEventListener("submit", (event) => {
    event.preventDefault();
    clearTimeout(pause);
    run();
    // Nothing to type to while the code doesn't compile. The message says why.
    if (root.classList.contains("ts-stale")) return;
    type(input.value);
    input.value = "";
  });
  part(root, "tries").addEventListener("click", (event) => {
    const line = (event.target as Element).closest<HTMLElement>("[data-line]")?.dataset.line;
    if (line) type(line);
  });
  const clear = part<HTMLButtonElement>(root, "clear");
  clear.addEventListener("click", () => {
    lines = [];
    run();
    input.focus({ preventScroll: true });
  });
  part(root, "screen").addEventListener("click", () => {
    if (!getSelection()?.toString()) input.focus({ preventScroll: true });
  });
  code.readOnly = false;
  input.disabled = clear.disabled = false;
  draw();

  return {
    /** "out: ls >there; cat there" puts in a version and starts a session; "ls" types a line. */
    apply(state) {
      const m = /^(\w+): ?(.*)$/.exec(state);
      if (!m) return type(state);
      lines = m[2].split("; ");
      set(VERSIONS[m[1]]);
    },
    target: () => root.querySelector(matchMedia("(min-width: 1180px)").matches ? ".ts-text mark" : ".ts-side"),
  };
});
