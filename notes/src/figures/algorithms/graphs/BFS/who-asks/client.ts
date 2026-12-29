import { define, part } from "#lib/figure.ts";
import { STARTS, all, best, cautious, levels, published, type Side, type Start } from "./model.ts";
import { FIRST, rows, verdict } from "./render.ts";

const PLANS = { reached: (ls) => all(ls, "reached"), unreached: (ls) => all(ls, "unreached"), published, cautious, best } satisfies Record<string, (ls: ReturnType<typeof levels>) => Side[]>;

define("who-asks", (root) => {
  const start = part<HTMLSelectElement>(root, "start");
  const list = part(root, "rows");
  let sides: Side[] = [], known: boolean[] = [];

  const draw = () => {
    const from = start.value as Start;
    list.innerHTML = rows(from, sides, known);
    part(root, "verdict").innerHTML = verdict(from, sides);
  };
  const reset = (from: Start, plan: keyof typeof PLANS) => {
    start.value = from;
    sides = PLANS[plan](levels(from));
    known = sides.map((s) => s === "unreached");
    draw();
  };

  start.addEventListener("change", () => reset(start.value as Start, "reached"));
  list.addEventListener("change", (event) => {
    const radio = event.target as HTMLInputElement;
    const i = Number(radio.name.slice(3));
    sides[i] = radio.value as Side;
    // What the others read stays known once they have read.
    known[i] ||= sides[i] === "unreached";
    draw();
    list.querySelector<HTMLInputElement>(`input[name="wa-${i}"]:checked`)?.focus();
  });
  reset(STARTS.includes(start.value as Start) ? (start.value as Start) : FIRST, "reached");

  return {
    /** "HNL published": a start and a plan. */
    apply(state) {
      const [from, plan] = state.split(" ");
      reset(from as Start, plan as keyof typeof PLANS);
    },
  };
});
