import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { run } from "./model.ts";
import { laneHtml, laneLabel, markHtml, resultHtml, START } from "./render.ts";

define("cache-lease-term", (root) => {
  const v = { ...START, cut: [...START.cut] };
  const term = part<HTMLInputElement>(root, "term");
  const write = part<HTMLInputElement>(root, "write");
  const boxes = [...root.querySelectorAll<HTMLInputElement>('[name="cut"]')];

  const draw = eachFrame(() => {
    const r = run(v.term, v.write, v.cut);
    for (const el of root.querySelectorAll<HTMLElement>("[data-lane]")) {
      const i = Number(el.dataset.lane);
      el.innerHTML = laneHtml(v, r, i);
      el.setAttribute("aria-label", laneLabel(v, r, i));
    }
    part(root, "mark").innerHTML = markHtml(v, r);
    part(root, "result").innerHTML = resultHtml(v, r);
    part(root, "termsay").textContent = `${v.term} s`;
    part(root, "writesay").textContent = `${v.write} s`;
  });
  const read = () => {
    v.term = Number(term.value);
    v.write = Number(write.value);
    v.cut = boxes.map((b) => b.checked);
    draw();
  };
  enable(root);
  root.addEventListener("input", read);
  root.addEventListener("change", read);

  return {
    /** "10 30 2": the term, when the write arrives, and the caches cut off ("0" for none). */
    apply(state) {
      const [t, w, cut] = state.split(" ");
      term.value = t;
      write.value = w;
      boxes.forEach((b, i) => (b.checked = cut.includes(String(i + 1))));
      read();
    },
  };
});
