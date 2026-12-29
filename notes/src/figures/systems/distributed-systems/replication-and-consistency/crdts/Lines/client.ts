import { define, enable, part } from "../../../../../../lib/figure.ts";
import { PHONES } from "../Editors/model.ts";
import { START, run, type NameRule, type State, type Way } from "./model.ts";
import { listHtml, typedHtml, verdict } from "./render.ts";

const fresh = <T>(x: T): T => JSON.parse(JSON.stringify(x));

define("two-lists", (root) => {
  let s: State = fresh(START);
  const draw = () => {
    const list = run(s);
    for (const p of PHONES) part(root, `own${p}`).innerHTML = typedHtml(p, s.way[p]);
    part(root, "list").innerHTML = listHtml(list);
    part(root, "verdict").textContent = verdict(list);
    for (const i of root.querySelectorAll<HTMLInputElement>("input")) {
      const what = i.name.split("-")[1];
      i.checked = i.value === (what === "rule" ? s.rule : s.way[what as "Iris" | "Omar"]);
    }
  };
  root.addEventListener("change", (event) => {
    const i = event.target as HTMLInputElement;
    const what = i.name.split("-")[1];
    if (what === "rule") s.rule = i.value as NameRule;
    else s.way[what as "Iris" | "Omar"] = i.value as Way;
    draw();
  });
  enable(root);
  draw();
  return {
    /** "rule Iris's way Omar's way", such as "either up up". */
    apply(state) {
      const [rule, Iris, Omar] = state.split(" ");
      s = { rule: rule as NameRule, way: { Iris: Iris as Way, Omar: Omar as Way } };
      draw();
    },
  };
});
