// A still drawing: the ten words of audio's component when an edge joins them
// to the largest one, renamed one by one, or by one pointer from the old name.

/** The first word is the component's name. The test compares both with the list. */
export const SMALL = ["addie", "addio", "addis", "addle", "audio", "audit", "eddic", "eddie", "exdie", "iddio"];
export const LARGE = { name: "aahed", size: 14349 };

const [old, ...others] = SMALL;
const row = (word: string, written: boolean, below = ""): string => `<li${written ? ' class="le-new"' : ""}>${word}${below}</li>`;
const rest = `<li class="le-rest">adele, ${(LARGE.size - 1).toLocaleString("en-US")} more</li>`;

function side(title: string, count: string, rows: string): string {
  return `<div class="le-side"><p class="le-title">${title}</p><p class="le-root">${LARGE.name}</p><ul>${rest}${rows}</ul><p class="le-count">${count}</p></div>`;
}

export function render(): string {
  const renamed = SMALL.map((w) => row(w, true)).join("");
  const pointed = row(old, true, `<ul>${others.map((w) => row(w, false)).join("")}</ul>`);
  return `<div class="le-sides">${side("Renaming", `<b>${SMALL.length} words</b> renamed, each 1 step from its name`, renamed)}${side("Union-find", `<b>1 pointer</b> written, ${others.length} words 2 steps from their name`, pointed)}</div>
<p class="le-key"><span class="le-swatch"></span>written when the edge arrives</p>`;
}
