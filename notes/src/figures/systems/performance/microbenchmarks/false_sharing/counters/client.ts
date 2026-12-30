import { define, enable, part } from "#lib/figure.ts";
import { answer, linesHtml, place } from "./render.ts";

define("fs-counters", (root) => {
  const start = part<HTMLInputElement>(root, "start");
  const guess = part<HTMLInputElement>(root, "guess");
  const show = part<HTMLButtonElement>(root, "show");
  const mark = part(root, "mark");
  const radios = [...root.querySelectorAll<HTMLInputElement>('[name="stride"]')];
  // Strides whose time has been asked for, with the guess made for each.
  const shown = new Map<number, number | null>();

  const stride = () => Number(radios.find((r) => r.checked)!.value);
  const draw = () => {
    const s = stride();
    const at = Number(start.value);
    const a = answer(s, at, shown.has(s), shown.has(s) ? shown.get(s)! : Number(guess.value));
    part(root, "lines").innerHTML = linesHtml(s, at);
    part(root, "startAt").textContent = String(at);
    part(root, "say").innerHTML = a.text;
    mark.hidden = a.mark === null;
    if (a.mark !== null) mark.style.left = place(a.mark);
    guess.disabled = !a.asks;
    show.style.visibility = a.asks ? "visible" : "hidden";
  };

  enable(root);
  draw();
  for (const el of [...radios, start, guess]) el.addEventListener("input", draw);
  show.addEventListener("click", () => {
    shown.set(stride(), Number(guess.value));
    draw();
  });

  return {
    /** "8", or "8 48" with the start of the array; "32!" also shows the time. */
    apply(state) {
      const [s, at = "0"] = state.replace("!", "").split(" ");
      radios.forEach((r) => (r.checked = r.value === s));
      start.value = at;
      if (state.endsWith("!") && !shown.has(Number(s))) shown.set(Number(s), null);
      draw();
    },
    target: () => part(root, "lines"),
  };
});
