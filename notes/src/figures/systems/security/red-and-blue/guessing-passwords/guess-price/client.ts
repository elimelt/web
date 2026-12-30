import { define, enable, part } from "#lib/figure.ts";
import { cardsWords, type Way } from "./model.ts";
import { START, footHtml, rowsHtml } from "./render.ts";

define("rb-guess-price", (root) => {
  const s = { ...START };
  const rows = part(root, "rows");
  const foot = part(root, "foot");
  const cards = part(root, "cards");
  const power = part<HTMLInputElement>(root, "power");
  const ways = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const draw = () => {
    for (const w of ways) w.checked = w.value === s.way;
    power.value = String(s.power);
    cards.textContent = cardsWords(s.power);
    power.setAttribute("aria-valuetext", cardsWords(s.power));
    rows.innerHTML = rowsHtml(s);
    foot.textContent = footHtml(s);
  };
  for (const w of ways)
    w.addEventListener("change", () => {
      s.way = w.value as Way;
      draw();
    });
  power.addEventListener("input", () => {
    s.power = Number(power.value);
    draw();
  });
  enable(root);
  return {
    // "scrypt 0" is scrypt against one graphics card, "sha256 3" SHA-256 against a thousand.
    apply: (state) => {
      const [way, p] = state.split(" ");
      s.way = way as Way;
      s.power = Number(p);
      draw();
    },
  };
});
