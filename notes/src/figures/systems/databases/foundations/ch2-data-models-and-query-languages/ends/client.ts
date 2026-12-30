import { define, enable, part } from "#lib/figure.ts";
import { CROWDS, crowd, type Born, type Plan } from "./model.ts";
import { START, peopleLabel, plansHtml, treeHtml } from "./render.ts";

define("dm-ends", (root) => {
  const slider = part<HTMLInputElement>(root, "people");
  let { plan, from } = START;
  const draw = () => {
    const people = crowd(CROWDS[Number(slider.value)]);
    const held = root.contains(document.activeElement) && (document.activeElement as HTMLInputElement).name === "plan";
    part(root, "tree").innerHTML = treeHtml(plan, people, from);
    part(root, "plans").querySelectorAll("label").forEach((l) => l.remove());
    part(root, "plans").insertAdjacentHTML("beforeend", plansHtml(plan, people, from, true));
    for (const r of root.querySelectorAll<HTMLInputElement>("[name=from]")) r.checked = r.value === from;
    part(root, "count").textContent = peopleLabel(people.length);
    slider.setAttribute("aria-valuetext", peopleLabel(people.length));
    if (held) root.querySelector<HTMLInputElement>(`[value="${plan}"]`)!.focus();
  };
  enable(root);
  draw();
  slider.addEventListener("input", draw);
  root.addEventListener("change", (event) => {
    const el = event.target as HTMLInputElement;
    if (el.name === "plan") plan = el.value as Plan;
    else if (el.name === "from") from = el.value as Born;
    else return;
    draw();
  });
  return {
    /** "3000 down na": people, plan, birthplace. */
    apply(to) {
      const [n, way, born] = to.split(" ");
      slider.value = String(CROWDS.indexOf(Number(n)));
      plan = way as Plan;
      from = born as Born;
      draw();
    },
  };
});
