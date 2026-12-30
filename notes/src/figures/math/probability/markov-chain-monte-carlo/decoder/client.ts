// Browser side: runs the walk, keeps the curves of earlier runs, and takes a text from the reader.

import { define, enable, part } from "#lib/figure.ts";
import { LAST, PASSAGE, advance, begin, clean, letters, readRight } from "./model.ts";
import { BATCH, START, count, goal, key, path, taken, tally, tried, words } from "./render.ts";

/** Curves of earlier runs that stay on the chart. */
const KEEP = 24;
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
  /** For each rule, the seeds that ran to the end, and whether the walk read the text. */
  const ended = { walk: new Map<number, boolean>(), climb: new Map<number, boolean>() };
  let marked: Element[] = [];

  /** Everything that depends on the text. */
  const lay = () => {
    get("text").innerHTML = words(run);
    get("key").innerHTML = key(run);
    for (const name of ["y1", "y2"]) get("goal").setAttribute(name, goal(run));
    get("goal-name").style.top = `${goal(run)}%`;
    draw(true);
  };
  const say = () => (get("spoken").textContent = `Reading after ${count(run)} steps: ${letters(run.cipher.map((s) => run.walk.key[s]))}`);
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
    get("last").innerHTML = single ? tried(last, walk.climb, new Set(run.cipher)) : "Running.";
    get("curve").setAttribute("d", path(run));
    get("curve").setAttribute("class", walk.climb ? "cw-climb" : "cw-walk");
    get("count").textContent = count(run);
    get("taken").textContent = taken(run);
    button.textContent = timer ? "Pause" : "Run";
    button.disabled = !timer && walk.tries >= LAST;
    part<HTMLButtonElement>(root, "one").disabled = walk.tries >= LAST;
  };
  const record = () => {
    if (run.walk.tries < LAST) return;
    ended[run.walk.climb ? "climb" : "walk"].set(seed, readRight(run) >= 0.9);
    get("tally").textContent = tally([...ended.walk.values()], [...ended.climb.values()]);
  };
  const stop = () => {
    clearTimeout(timer);
    timer = 0;
  };
  const go = () => {
    advance(run, calm ? 250 : SPEED);
    if (run.walk.tries >= LAST) {
      stop();
      record();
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
  /** A whole run from each of the next random keys, one after another so that the page stays alive. */
  const batch = (left: number) => {
    seed++;
    again(box.checked);
    advance(run, LAST);
    record();
    draw(true);
    if (left > 1) timer = window.setTimeout(() => batch(left - 1), 0);
    else say();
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
    record();
    draw(true);
  });
  part(root, "many").addEventListener("click", () => {
    stop();
    batch(BATCH);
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
    ended.walk.clear();
    ended.climb.clear();
    get("old").innerHTML = "";
    get("tally").textContent = tally([], []);
    run = begin(plain, seed, box.checked);
    lay();
  });

  return {
    /** walk or climb: that rule from the figure's first key, until the text is read or the tries are used up. many: the walk from the next keys. */
    apply(state) {
      if (plain !== PASSAGE) {
        own.value = plain = PASSAGE;
        ended.walk.clear();
        ended.climb.clear();
        run = begin(plain, START.seed, false);
        get("old").innerHTML = "";
      }
      seed = START.seed;
      if (state === "many") {
        stop();
        box.checked = false;
        batch(BATCH);
        return;
      }
      again(state === "climb");
      advance(run, LAST, (r) => r.walk.score >= r.goal - 1e-6);
      record();
      say();
      draw(true);
    },
  };
});
