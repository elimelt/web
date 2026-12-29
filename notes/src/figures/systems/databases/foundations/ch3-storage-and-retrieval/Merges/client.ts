import { define, enable, part } from "#lib/figure.ts";
import { BATCHES, best, cheapest, crowded, everything, follow, merge, run, start, write, type State } from "./model.ts";
import { filesHtml, nextLabel, opening, pilesHtml, scoreHtml, statusHtml } from "./render.ts";

define("storage-merges", (root) => {
  let s: State = opening();
  const least = new Map<number, number>();
  const fewest = (k: number) => least.get(k) ?? least.set(k, best(k).total).get(k)!;
  const next = root.querySelector<HTMLButtonElement>('[data-act="next"]')!;
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];

  const draw = () => {
    part(root, "piles").innerHTML = pilesHtml(s);
    part(root, "files").innerHTML = filesHtml(s);
    part(root, "score").innerHTML = scoreHtml(s);
    part(root, "status").innerHTML = statusHtml(s, s.times.length === BATCHES ? fewest(s.limit) : undefined);
    next.textContent = nextLabel(s);
    next.disabled = crowded(s);
    for (const r of radios) r.checked = +r.value === s.limit;
  };

  root.addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!button) return;
    if (button.dataset.file) {
      const i = +button.dataset.file;
      s = merge(s, i);
      draw();
      // The tapped file is gone, so focus goes to what comes next.
      next.focus({ preventScroll: true });
    } else if (button.dataset.act === "next") {
      s = s.times.length < BATCHES ? write(s) : write(start(s.limit));
      draw();
      if (crowded(s)) root.querySelector<HTMLElement>("[data-file]")?.focus({ preventScroll: true });
    } else if (button.dataset.act === "best") {
      s = follow(start(s.limit), best(s.limit).plan);
      draw();
    }
  });
  for (const r of radios)
    r.addEventListener("change", () => {
      s = write(start(+r.value));
      draw();
    });
  // Shows which files a tap would take along.
  const mark = (event: Event, on: boolean) => {
    const file = (event.target as Element).closest<HTMLElement>("[data-file]:not(:disabled)");
    for (const el of root.querySelectorAll<HTMLElement>("[data-file]")) el.classList.toggle("mg-taken", on && !!file && +el.dataset.file! >= +file.dataset.file!);
  };
  root.addEventListener("pointerover", (e) => mark(e, true));
  root.addEventListener("pointerout", (e) => mark(e, false));
  root.addEventListener("focusin", (e) => mark(e, true));
  root.addEventListener("focusout", (e) => mark(e, false));

  enable(root);
  draw();
  return {
    apply(state) {
      const [limit, how] = state.split(" ");
      const from = start(+limit);
      s = how === "best" ? follow(from, best(+limit).plan) : run(from, how === "cheapest" ? cheapest : everything);
      draw();
    },
  };
});
