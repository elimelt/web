import { define, enable, part } from "#lib/figure.ts";
import type { Follower } from "./model.ts";
import { answersHtml, logsHtml, room, START } from "./render.ts";

define("replica-survivor", (root) => {
  const arrive = part<HTMLButtonElement>(root, "arrive");
  const radios = [...root.querySelectorAll<HTMLInputElement>('[name="promoted"]')];
  let promoted: Follower = "near";
  let arrived = START;

  const draw = () => {
    for (const r of radios) r.checked = r.value === promoted;
    arrive.textContent = arrived < room(promoted) ? "Add a message" : "Remove the new messages";
    part(root, "logs").innerHTML = logsHtml(promoted, arrived);
    part(root, "answers").innerHTML = answersHtml(promoted, arrived);
  };

  for (const r of radios) {
    r.addEventListener("change", () => {
      promoted = r.value as Follower;
      arrived = 0;
      draw();
    });
  }
  arrive.addEventListener("click", () => {
    arrived = arrived < room(promoted) ? arrived + 1 : 0;
    draw();
  });
  enable(root);
  draw();
  return {
    // From the position in question down to the answers.
    target: () => root.querySelector(".rs-token"),
    /** The follower and how many messages it has taken since: "far 3". */
    apply(state) {
      const [f, k] = state.split(" ");
      promoted = f as Follower;
      arrived = Number(k);
      draw();
    },
  };
});
