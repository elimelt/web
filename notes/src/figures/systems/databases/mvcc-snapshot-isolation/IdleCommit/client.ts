import { define, part } from "#lib/figure.ts";
import { panelsHtml } from "./render.ts";

define("idle-commit", (root) => {
  const button = part<HTMLButtonElement>(root, "commit");
  const draw = (done: boolean) => {
    part(root, "panels").innerHTML = panelsHtml(done);
    button.setAttribute("aria-pressed", String(done));
  };
  button.addEventListener("click", () => draw(button.getAttribute("aria-pressed") !== "true"));
  draw(false);
  return { apply: (state) => draw(state === "commit") };
});
