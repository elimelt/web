// Browser side: runs the walk, keeps the curves of earlier runs, and takes a text from the reader.

import { define, enable, part } from "#lib/figure.ts";
import { LAST, PASSAGE, advance, begin, clean, letters } from "./model.ts";
import { START, count, goal, key, path, taken, tried, words } from "./render.ts";

/** Curves of earlier runs that stay on the chart. */
const KEEP = 12;
const SPEED = 10;

define("pb-cipher-walk", (root) => {
  const get = (name: string) => part(root, name);
  const box = part<HTMLInputElement>(root, "climb");
  const own = part<HTMLTextAreaElement>(root, "own");
  const button = part<HTMLButtonElement>(root, "run");
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let plain = PASSAGE;
  let seed = START.seed;
  let run = begin(plain, seed, false);
  let timer = 0;
  let marked: Element[] = [];

  /** Everything that depends on the text. */
  const lay = () => {
    get("text").innerHTML = words(run);
    get("key").innerHTML = key(run);
    for (const name of ["y1", "y2"]) get("goal").setAttribute(name, goal(run));
    get("goal-name").style.top = `${goal(run)}%`;
    draw(true);
  };
  const say = () => (get("spoken").textContent = `Reading after ${count(run)} tries: ${letters(run.cipher.map((s) => run.walk.key[s]))}`);
  const draw = (single: boolean) => {
    const { walk, right, last } = run;
    for (const cell of get("key").children) {
      const s = Number((cell as HTMLElement).dataset.k);
      const b = cell.lastElementChild!;
      const now = letters([walk.key[s]]);
      if (b.textContent === now) continue;
      b.textContent = now;
      b.className = walk.key[s] === right[s] ? "cw-ok" : "";
      for (const u of get("text").querySelectorAll(`[data-s="${s}"]`)) {
        u.textContent = now;
        u.className = b.className;
      }
    }
    for (const cell of marked) cell.removeAttribute("data-on");
    marked = single && last ? [last.a, last.b].map((s) => get("key").children[s - 1]) : [];
    for (const cell of marked) cell.setAttribute("data-on", last!.taken ? "taken" : "refused");
    get("last").innerHTML = single ? tried(last, walk.climb) : "Running.";
    get("curve").setAttribute("d", path(run));
    get("curve").setAttribute("class", walk.climb ? "cw-climb" : "cw-walk");
    get("count").textContent = count(run);
    get("taken").textContent = taken(run);
    button.textContent = timer ? "Pause" : "Run";
    button.disabled = !timer && walk.tries >= LAST;
    part<HTMLButtonElement>(root, "one").disabled = walk.tries >= LAST;
  };
  const stop = () => {
    clearTimeout(timer);
    timer = 0;
  };
  const go = () => {
    advance(run, calm ? 250 : SPEED);
    if (run.walk.tries >= LAST) {
      stop();
      say();
      draw(true);
      return;
    }
    timer = window.setTimeout(go, calm ? 500 : 16);
    draw(false);
  };
  /** Keeps the curve so far, and starts from the random key that belongs to the seed. */
  const again = (climb: boolean) => {
    stop();
    if (run.walk.tries > 0) {
      const old = get("old");
      old.insertAdjacentHTML("beforeend", `<path class="${run.walk.climb ? "cw-climb" : "cw-walk"}" d="${path(run)}"/>`);
      while (old.children.length > KEEP) old.firstElementChild!.remove();
    }
    box.checked = climb;
    run = begin(plain, seed, climb);
    lay();
  };
  const finish = () => {
    advance(run, LAST);
    say();
    draw(true);
  };

  enable(root);
  box.checked = false;
  own.value = PASSAGE;
  advance(run, START.tries);
  draw(true);

  button.addEventListener("click", () => {
    if (timer) {
      stop();
      say();
      draw(true);
    } else go();
  });
  part(root, "one").addEventListener("click", () => {
    stop();
    advance(run, 1);
    draw(true);
  });
  part(root, "fresh").addEventListener("click", () => {
    seed++;
    const running = timer !== 0;
    again(box.checked);
    if (running) go();
  });
  // The same start and the same random numbers under the other rule.
  box.addEventListener("change", () => {
    const running = timer !== 0;
    again(box.checked);
    if (running) go();
  });
  own.addEventListener("input", () => {
    const text = clean(own.value);
    if (!text || text === plain) return;
    stop();
    plain = text;
    get("old").innerHTML = "";
    run = begin(plain, seed, box.checked);
    lay();
  });

  return {
    /** walk or climb: that rule from the figure's first key, all tries at once. */
    apply(state) {
      seed = START.seed;
      again(state === "climb");
      finish();
    },
  };
});
