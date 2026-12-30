import { define, enable, part } from "#lib/figure.ts";
import { deliver, finish, start, type Sender } from "./model.ts";
import { aHtml, heardHtml, lineHtml, linksHtml, verdictHtml } from "./render.ts";

define("me-inbox", (root) => {
  const overtake = part<HTMLInputElement>(root, "overtake");
  let s = start();

  const draw = (focus?: Sender) => {
    part(root, "a").innerHTML = aHtml(s, true);
    part(root, "links").innerHTML = linksHtml(s, overtake.checked, true);
    part(root, "line").innerHTML = lineHtml(s);
    part(root, "heard").innerHTML = heardHtml(s);
    part(root, "verdict").innerHTML = verdictHtml(s);
    // The pressed message is gone, so the keyboard moves to the next one.
    if (focus) (root.querySelector<HTMLElement>(`.in-msg[name="${focus}"]:enabled`) ?? root.querySelector<HTMLElement>(".in-msg:enabled") ?? part(root, "again")).focus();
  };
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.name === "again") {
      s = start();
      draw();
    } else if (b.name === "finish") {
      s = finish(s);
      draw("A");
    } else if (b.classList.contains("in-msg")) {
      s = deliver(s, b.name as Sender, Number(b.value));
      draw(b.name as Sender);
    }
  });
  overtake.addEventListener("change", () => draw());
  enable(root);
  draw();
  return {
    /** Letters: the sender whose next message arrives; "f" lets A finish; "x" delivers A's second message first. */
    apply(state) {
      s = start();
      overtake.checked = state.includes("x");
      for (const step of state) s = step === "f" ? finish(s) : step === "x" ? deliver(s, "A", 1) : deliver(s, step as Sender);
      draw();
    },
  };
});
