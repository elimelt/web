import { ASKED, SENDERS, first, missing, start, type State } from "./model.ts";

export function linksHtml(s: State, overtake: boolean, live: boolean): string {
  return SENDERS.map((from) => {
    const mail = s.links[from];
    const chips = mail
      .map((m, i) => {
        const open = live && !s.bWrites && (overtake || i === 0);
        return `<button type="button" class="in-msg" name="${from}" value="${i}" aria-label="Deliver ${from}'s ${m.kind}, number ${m.stamp}"${open ? "" : " disabled"}>${m.kind} <b>${m.stamp}</b></button>`;
      })
      .join("");
    return `<div class="in-link of-${from.toLowerCase()}"><b class="in-from">${from}</b><span class="in-wire">${chips || '<span class="in-none">nothing on its way</span>'}</span></div>`;
  }).join("");
}

export function lineHtml(s: State): string {
  return s.line.map((x) => `<li class="of-${x.name.toLowerCase()}"><b>${x.name}</b> ${x.stamp}</li>`).join("");
}

export function heardHtml(s: State): string {
  const no = missing(s);
  return SENDERS.map((n) => {
    const later = !no.includes(n);
    const what = later ? `${s.heard[n]}, later` : s.heard[n] ? `${s.heard[n]}, earlier` : "nothing";
    return `<li class="of-${n.toLowerCase()}${later ? " in-ok" : ""}"><b>${n}</b> ${what}</li>`;
  }).join("");
}

const names = (x: string[]) => (x.length < 3 ? x.join(" and ") : `${x.slice(0, -1).join(", ")} and ${x[x.length - 1]}`);

export function verdictHtml(s: State): string {
  if (s.bWrites) return s.aWrites ? '<span class="in-bad">A and B write at the same time.</span>' : '<span class="in-good">B writes.</span> It is first in its line, and nothing earlier can still arrive.';
  const no = missing(s);
  if (!first(s)) return `B waits, because ${s.line[0].name} is ahead of it.`;
  return `B waits. It is first in its line, but ${names(no)} may have asked before ${ASKED}.`;
}

export const aHtml = (s: State, live: boolean): string =>
  s.aWrites ? `<b>A</b> is writing. <button type="button" name="finish"${live ? "" : " disabled"}>Let A finish</button>` : "<b>A</b> has finished.";

export function render(): string {
  const s = start();
  return `<p class="in-a of-a" data-part="a">${aHtml(s, false)}</p>
<div class="in-body"><div class="in-links" data-part="links">${linksHtml(s, false, false)}</div>
<div class="in-b"><h4>What B knows</h4>
<dl><dt>Its line</dt><dd><ol data-part="line">${lineHtml(s)}</ol></dd>
<dt>Latest number from</dt><dd><ul data-part="heard">${heardHtml(s)}</ul></dd></dl></div></div>
<p class="in-verdict" data-part="verdict" aria-live="polite">${verdictHtml(s)}</p>
<p class="in-foot"><label><input type="checkbox" name="overtake" disabled> messages may overtake each other</label> <button type="button" name="again" disabled>Start again</button></p>`;
}
