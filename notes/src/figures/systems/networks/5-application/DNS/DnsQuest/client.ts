// Browser side: a press on a zone sends the question to its server.

import { define, enable, part } from "#lib/figure.ts";
import { ask, answers, next, start, wait, zones, type State } from "./model.ts";
import { bare, cacheHtml, headText, named, opening, questionHtml, replyHtml, scoreHtml, solved, stepLabel } from "./render.ts";

define("dns-quest", (root) => {
  let s = solved();

  const draw = (note?: string) => {
    const done = !s.questions.length;
    part(root, "question").innerHTML = questionHtml(s);
    part(root, "reply").innerHTML = replyHtml(s, note);
    part(root, "cache").innerHTML = cacheHtml(s, true);
    part(root, "score").innerHTML = scoreHtml(s);
    part(root, "head").textContent = headText(s);
    part(root, "step").textContent = stepLabel(s);
    part(root, "more").hidden = !done;
  };
  /** Pressing a button redraws it away; keep the keyboard near where it was. */
  const focus = (zone?: string) => {
    const rows = [...root.querySelectorAll<HTMLButtonElement>('button[name="zone"]:not(:disabled)')];
    (rows.find((r) => r.value === zone) ?? rows.at(-1) ?? root.querySelector<HTMLButtonElement>('button[name="job"]'))?.focus({ preventScroll: true });
  };
  const known = (x: State) => new Set([...zones(x).map((z) => z.zone), ...answers(x).map((k) => k.name)]);

  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled) return;
    if (b.name === "zone") {
      s = ask(s, b.value);
      draw();
      focus(b.value);
    } else if (b.name === "step") {
      s = s.questions.length ? ask(s, next(s)) : opening();
      draw();
    } else if (b.name === "job") {
      s = start(s, b.value);
      draw();
      focus();
    } else if (b.name === "wait") {
      const before = known(s);
      s = wait(s, Number(b.value));
      const now = known(s);
      const gone = [...before].filter((n) => !now.has(n)).map(bare);
      s = { ...s, sent: [] };
      draw(`<p class="dq-said">${gone.length ? `Expired: ${gone.join(", ")}.` : "Nothing has expired."}</p>`);
      part(root, "question").textContent = `${b.textContent} later`;
      part(root, "score").textContent = "The next lookup uses what is left in the cache.";
    }
  });
  enable(root);
  draw();
  return {
    apply(state) {
      s = named(state);
      draw();
    },
  };
});
