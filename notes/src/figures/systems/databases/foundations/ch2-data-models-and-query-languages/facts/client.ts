import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { FACTS, type Fact } from "./model.ts";
import { answerHtml, factsHtml } from "./render.ts";

const MOST = 80;

define("dm-facts", (root) => {
  const query = part<HTMLTextAreaElement>(root, "query");
  const list = part(root, "facts");
  const fact = part<HTMLInputElement>(root, "fact");
  const problem = part(root, "problem");
  const facts: Fact[] = FACTS.map((f) => [...f] as Fact);
  const out = new Set<number>();

  const draw = () => {
    const kept = facts.filter((_, i) => !out.has(i));
    const { html, used } = answerHtml(kept, query.value.slice(0, 600));
    part(root, "answer").innerHTML = html;
    const focus = (document.activeElement as HTMLElement | null)?.dataset?.fact;
    list.innerHTML = factsHtml(facts, out, new Set([...used].map((i) => kept[i].join(" "))), true);
    if (focus) list.querySelector<HTMLElement>(`[data-fact="${focus}"]`)?.focus();
  };
  const add = (text: string): string => {
    const words = text.trim().split(/\s+/);
    if (words.length !== 3) return "A fact has three words.";
    const at = facts.findIndex((f) => f.join(" ") === words.join(" "));
    if (at >= 0) out.delete(at);
    else if (facts.length >= MOST) return "No room for more facts.";
    else facts.push(words as Fact);
    return "";
  };

  enable(root);
  draw();
  query.addEventListener("input", eachFrame(draw));
  list.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-fact]");
    if (!b) return;
    const i = Number(b.dataset.fact);
    if (!out.delete(i)) out.add(i);
    draw();
  });
  part(root, "form").addEventListener("submit", (event) => {
    event.preventDefault();
    problem.textContent = add(fact.value);
    draw();
  });
  return {
    /** Query lines separated by ";", then after "|" facts to add first, also separated by ";". */
    apply(to) {
      const [lines, more = ""] = to.split("|");
      for (const f of more.split(";").filter((x) => x.trim())) add(f);
      query.value = lines.split(";").map((l) => l.trim()).join("\n");
      problem.textContent = "";
      draw();
    },
    // The query and its answers, since on a phone the figure is taller than the screen.
    target: () => root.querySelector(".fa-top"),
  };
});
