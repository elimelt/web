import { HASHES, NAMES, SERVERS, leave, marks, type Mode, type State } from "./model.ts";

export const OPENING: State = { gone: 0, mode: "udp" };
const ROWS = 6;
const MODES: [Mode, string][] = [["udp", "UDP"], ["tcp", "TCP"], ["migrate", "TCP with tcp_migrate_req"]];

const bar = (group: number[], cell: (server: number) => string): string => group.map(cell).join("");

export function beforeHtml(s: State): string {
  return bar(SERVERS, (n) => `<button type="button" name="gone" value="${n}" aria-pressed="${n === s.gone}" aria-label="Server ${NAMES[n]} leaves" disabled>${NAMES[n]}</button>`);
}

export function afterHtml(s: State): string {
  return bar(leave(SERVERS, s.gone), (n) => `<span>${NAMES[n]}</span>`);
}

export function marksHtml(s: State): string {
  return marks(s)
    .map((m, i) => {
      const cls = m.fate === "same" ? "same" : m.fate === "lost" ? "lost" : m.was === s.gone ? "orphan" : "moved";
      const at = ((m.hash / 2 ** 32) * 100).toFixed(2);
      const title = `${NAMES[m.was]}${m.now === null ? ", then reset" : m.now === m.was ? "" : `, then ${NAMES[m.now]}`}`;
      return `<i class="cl-${cls}${m.kind === "accepted" ? " cl-accepted" : ""}" style="left:${at}%;left:clamp(8px, ${at}%, 100% - 8px);top:${((i % ROWS) + 0.5) * (100 / ROWS)}%" title="${title}">${cls === "lost" ? "×" : ""}</i>`;
    })
    .join("");
}

export function legendHtml(s: State): string {
  const orphan = `<span><i class="cl-orphan"></i> another server, because its own left</span>`;
  if (s.mode === "udp") return `<span><i class="cl-same"></i> the same server</span><span><i class="cl-moved"></i> another server, though its own is still there</span>${orphan}`;
  return `<span><i class="cl-same cl-accepted"></i> accepted, keeps its server</span><span><i class="cl-same"></i> not accepted yet, keeps its server</span>${s.mode === "tcp" ? `<span><i class="cl-lost">×</i> not accepted yet, reset</span>` : orphan}`;
}

/** What the new division is for. The marks of a connection hang on the upper bar. */
export const nextHtml = (s: State): string =>
  ({ udp: "Where the next packet goes", tcp: "Where new connections go", migrate: "Where new connections go, and those handed over" })[s.mode];

export function verdictHtml(s: State): string {
  const all = marks(s);
  const gone = NAMES[s.gone];
  if (s.mode === "udp") {
    const orphans = all.filter((m) => m.was === s.gone).length;
    const moved = all.filter((m) => m.was !== s.gone && m.fate === "moved").length;
    return `<b>${moved + orphans} of ${HASHES.length} flows now reach a server that has never seen them.</b> ${gone} had only ${orphans} of these.`;
  }
  const mine = all.filter((m) => m.was === s.gone);
  const hit = mine.filter((m) => m.fate !== "same").length;
  const rest = `The other ${HASHES.length - hit} connections stay where they are.`;
  return s.mode === "tcp"
    ? `<b>${hit} connections are reset:</b> those of ${gone} that it had not accepted when it closed its listening socket. ${rest}`
    : `<b>None is reset.</b> The ${hit} that ${gone} had not accepted go to the servers that the new division gives them. ${rest}`;
}

export function render(): string {
  const s = OPENING;
  const modes = MODES.map(([m, words]) => `<label><input type="radio" name="mode" value="${m}"${m === s.mode ? " checked" : ""} disabled> ${words}</label>`).join("");
  return `<div class="cl-modes" role="radiogroup" aria-label="Kind of flow">${modes}</div>
<p class="cl-head">Four servers. Press the one that leaves.</p>
<div class="cl-bar" data-part="before">${beforeHtml(s)}</div>
<div class="cl-marks" data-part="marks" aria-hidden="true">${marksHtml(s)}</div>
<p class="cl-head" data-part="next">${nextHtml(s)}</p>
<div class="cl-bar cl-after" data-part="after">${afterHtml(s)}</div>
<p class="cl-axis" aria-hidden="true"><span>hash 0</span><span>2<sup>32</sup></span></p>
<p class="cl-legend" data-part="legend">${legendHtml(s)}</p>
<p class="cl-verdict" data-part="verdict" aria-live="polite">${verdictHtml(s)}</p>`;
}
