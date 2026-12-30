// Browser side: covering books, one at a time or from the oldest on, and
// switching readers. A reader's votes are fetched when first needed.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { all, fade, last, open, view, type Shelf } from "./model.ts";
import { coverText, list, spines, verdict } from "./render.ts";

const FOLDER = "/ml/recommender-systems/sequential-recommendation-experiments";

define("book-shelf", (root) => {
  const box = part(root, "shelf");
  const slider = part<HTMLInputElement>(root, "cover");
  const label = part<HTMLOutputElement>(root, "open");
  const loaded = new Map<string, Promise<Shelf>>();
  let shelf: Shelf | null = null;
  let weight: number[] = [];
  let note = "";
  let top = 1;

  const draw = eachFrame(() => {
    if (!shelf) return;
    const v = view(shelf, weight);
    box.querySelectorAll<HTMLButtonElement>(".bs-book").forEach((b, i) => {
      b.style.setProperty("--open", String(weight[i]));
      b.classList.toggle("bs-shut", weight[i] === 0);
      b.setAttribute("aria-pressed", String(weight[i] === 0));
    });
    label.value = note;
    part(root, "verdict").innerHTML = verdict(v, shelf.next);
    part(root, "list").innerHTML = list(v, top);
  });

  const set = (w: number[], words: string, covered: number) => {
    weight = w;
    note = words;
    slider.value = String(covered);
    slider.setAttribute("aria-valuetext", words);
    draw();
  };
  const cover = (covered: number) => {
    if (shelf) set(last(shelf, shelf.books.length - covered), coverText(covered, shelf.books.length), covered);
  };

  const get = (id: string): Promise<Shelf> => {
    if (!loaded.has(id)) {
      const p = fetch(`${FOLDER}/shelf-${id}.json`).then((r) => {
        if (!r.ok) throw new Error(`${r.status}`);
        return r.json();
      });
      loaded.set(id, p.then(open));
      p.catch(() => loaded.delete(id));
    }
    return loaded.get(id)!;
  };
  const show = async (id: string): Promise<void> => {
    try {
      const s = await get(id);
      const radio = root.querySelector<HTMLInputElement>(`input[value="${id}"]`);
      if (radio) radio.checked = true;
      if (shelf !== s) {
        if (shelf) box.innerHTML = spines(s.books, s.forNext, true);
        shelf = s;
        top = view(s, all(s)).rows[0].score;
        slider.max = String(s.books.length - 1);
        cover(0);
      }
      enable(root);
    } catch {
      part(root, "verdict").textContent = "The data did not load, so this shows one recorded state.";
    }
  };

  const toggle = (b: HTMLButtonElement) => {
    if (!shelf) return;
    const i = Number(b.value);
    const w = weight.map((x): 0 | 1 => (x > 0 ? 1 : 0));
    w[i] = w[i] ? 0 : 1;
    const n = w.filter(Boolean).length;
    // The slider follows only while the covered books are the oldest ones.
    const covered = w.length - n;
    const plain = w.every((x, k) => x === (k >= covered ? 1 : 0));
    set(w, plain && n ? coverText(covered, w.length) : `${n} of ${w.length} counted`, plain ? Math.min(covered, w.length - 1) : Number(slider.value));
  };
  box.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>(".bs-book");
    if (b) toggle(b);
  });
  // One stop for the whole shelf; arrow keys walk along it.
  box.addEventListener("keydown", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>(".bs-book");
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!b || !step) return;
    e.preventDefault();
    const to = (step > 0 ? b.nextElementSibling : b.previousElementSibling) as HTMLButtonElement | null;
    if (!to) return;
    b.tabIndex = -1;
    to.tabIndex = 0;
    to.focus();
  });
  slider.addEventListener("input", () => cover(Number(slider.value)));
  root.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.name === "reader") void show(t.value);
  });

  const first = root.querySelector<HTMLInputElement>('input[name="reader"]')!.value;
  void show(first);
  return {
    /** "<reader> last <n>", "<reader> all" or "<reader> fade <half-life>". */
    async apply(state) {
      const [id, what, n] = state.split(" ");
      await show(id);
      if (!shelf) return;
      const size = shelf.books.length;
      if (what === "last") cover(size - Number(n));
      else if (what === "fade") set(fade(shelf, Number(n)), Number(n) === 1 ? "each book counts half as much as the next" : `the weight halves every ${n} books`, 0);
      else cover(0);
    },
  };
});
