import { define, enable, part } from "#lib/figure.ts";
import { CROWDS, crowd, walk, PLANS, type Plan } from "./model.ts";
import { START, peopleLabel, plansHtml, treeHtml } from "./render.ts";

define("dm-ends", (root) => {
  const slider = part<HTMLInputElement>(root, "people");
  let { plan } = START;
  const draw = () => {
    const people = crowd(CROWDS[Number(slider.value)]);
    const held = root.contains(document.activeElement) && (document.activeElement as HTMLInputElement).name === "plan";
    part(root, "tree").innerHTML = treeHtml(plan, people);
    part(root, "plans").querySelectorAll("label").forEach((l) => l.remove());
    part(root, "plans").insertAdjacentHTML("beforeend", plansHtml(plan, people, true));
    part(root, "count").textContent = peopleLabel(people.length);
    slider.setAttribute("aria-valuetext", peopleLabel(people.length));
    if (held) root.querySelector<HTMLInputElement>(`[value="${plan}"]`)!.focus();
  };
  enable(root);
  draw();
  slider.addEventListener("input", draw);
  root.addEventListener("change", (event) => {
    const el = event.target as HTMLInputElement;
    if (el.name !== "plan") return;
    plan = el.value as Plan;
    draw();
  });
  return {
    /** "3000 down": people, plan; "3000 best" picks the plan that reads least. */
    apply(to) {
      const [n, which] = to.split(" ");
      slider.value = String(CROWDS.indexOf(Number(n)));
      const people = crowd(Number(n));
      plan = which === "best" ? [...PLANS].sort((a, b) => walk(a.id, people).rows - walk(b.id, people).rows)[0].id : (which as Plan);
      draw();
    },
  };
});
