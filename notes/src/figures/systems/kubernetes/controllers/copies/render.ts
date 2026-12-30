// Both repairs, each run as two copies at once. Drawn when the page is built.

import { runAll, TWO } from "../repair/model.ts";
import { NAMES, WAIT } from "../repair/programs.ts";
import { chart } from "../repair/render.ts";

const one = (title: string, source: string): string => {
  const [r] = runAll(source, 50, [TWO]);
  const says = r.peak > r.most ? `Each copy creates five: ${r.peak} pods, then back to ${r.final}.` : `The second copy finds every name taken, so there are never more than ${r.peak}.`;
  return `<div><b>${title}</b>${chart(r)}<span>${says}</span></div>`;
};

export const render = (): string => `<div class="tc-pair">${one("Waiting for its own writes", WAIT)}${one("Fixed names", NAMES)}</div>
<figcaption>Two copies of each version, both started at 0 ms, in the same simulation. Orange is more than the five asked for.</figcaption>`;
