import { NINE, companyOf, finish, stable } from "../market.ts";
import { C, S, W, listSvg, type Look } from "../sides.ts";

const COL = 118;
const ROW = 27;
const TITLES = {
  companies: ["Result of the run", "Also stable", "Also stable"],
  students: ["Companies propose", "Also stable", "Students propose"],
};

/** The three stable matchings, read in one side's lists; in the companies', their run's refusals are crossed out. */
export function render(side: "companies" | "students"): string {
  const no = side === "companies" ? finish(NINE).refused : [];
  const looks = (m: number[]): Look[] =>
    side === "companies"
      ? NINE.companies.map((l, c) => ({ name: C(c), list: l.map(S), boxed: S(m[c]), crossed: no.filter((p) => p[0] === c).map((p) => S(p[1])) }))
      : NINE.students.map((l, s) => ({ name: S(s), list: l.map(C), boxed: C(companyOf(m, s)), crossed: [] }));
  const all = stable(NINE);
  const drawn = all
    .map((m, k) => {
      const rows = looks(m)
        .map((l, i) => `<text class="sm-who" font-size="13" font-weight="650" x="0" y="${42 + i * ROW}">${l.name}</text>${listSvg(l, 27, 42 + i * ROW, 20)}`)
        .join("");
      return `<g transform="translate(${k * COL} 0)"><text class="mt-title" font-size="11.5" x="0" y="12">${TITLES[side][k]}</text>${rows}</g>`;
    })
    .join("");
  const label = all.map((m, k) => `${TITLES[side][k]}: ${m.map((s, c) => `${C(c)} with ${S(s)}`).join(", ")}`).join(". ");
  const crossed = no.length ? ` Crossed out, refused in the run: ${no.map(([c, s]) => `${C(c)} by ${S(s)}`).join(", ")}.` : "";
  return `<svg class="sm-sides mt-${side}" viewBox="0 0 ${W} ${46 + 3 * ROW}" role="img" aria-label="${label}.${crossed}">${drawn}</svg>`;
}
