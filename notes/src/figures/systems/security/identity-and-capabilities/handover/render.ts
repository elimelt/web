// The marks to set, then the processes as a tree, each with a strip of the 41 capabilities.
import { count, family, FILES, key, LAUNCHERS, verdict, type Row, type State } from "./model.ts";

const strip = (mask: bigint): string => {
  let cells = "";
  for (let i = 0; i < 41; i++) cells += (mask >> BigInt(i)) & 1n ? (i === 10 ? '<i class="port"></i>' : '<i class="rest"></i>') : "<i></i>";
  return `<span class="strip" aria-hidden="true">${cells}</span>`;
};

const holds = (mask: bigint): string => (mask === 0n ? "nothing" : count(mask) === 1 ? "port 80" : `all ${count(mask)}`);

const row = (r: Row): string =>
  `<li style="--depth:${r.depth}"><span class="name">${r.name}</span>${strip(r.mask)}<span class="says"><b>${holds(r.mask)}</b> ${r.why}</span></li>`;

export const tree = (s: State): string => family(s).map(row).join("");

const choices = (name: string, all: Record<string, string>, now: string, mono: boolean): string =>
  Object.entries(all)
    .map(([id, text]) => `<label><input type="radio" name="${name}" value="${id}"${id === now ? " checked" : ""} disabled> ${mono && text.startsWith("=") ? `<code>${text}</code>` : text}</label>`)
    .join("");

export function render(s: State, id: string): string {
  return `<div class="marks">
<fieldset><legend>The launcher</legend>${choices(`${id}-launcher`, LAUNCHERS, s.launcher, false)}<label class="nnp"><input type="checkbox" name="nnp"${s.nnp ? " checked" : ""} disabled> and sets <code>no_new_privs</code></label></fieldset>
<fieldset><legend>The server’s file</legend>${choices(`${id}-file`, FILES, s.file, true)}</fieldset>
</div>
<ul class="tree" data-part="tree" data-state="${key(s)}">${tree(s)}</ul>
<p class="verdict" data-part="verdict" aria-live="polite">${verdict(s)}</p>
<p class="foot">One cell for each capability, 0 to 40: <span class="k port"></span> port 80, <span class="k rest"></span> the others. The recording machine lacks number 24.</p>`;
}
