// Five setups, eight workers each: how often each was woken, and how often it
// was the one that got the connection.

export interface Run { connections: number; cpu_us: number; woke: number[]; got: number[] }
export type Setup = "accept" | "own-level" | "own-exclusive" | "shared-level" | "shared-edge";

export const SETUPS: [Setup, string, string][] = [
  ["own-level", "An epoll instance each", "EPOLLIN"],
  ["own-exclusive", "An epoll instance each", "EPOLLIN | EPOLLEXCLUSIVE"],
  ["shared-level", "One instance for all", "EPOLLIN"],
  ["shared-edge", "One instance for all", "EPOLLIN | EPOLLET"],
  ["accept", "No epoll", "all sleep in accept"],
];

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
/** Threads woken for each connection. */
export const perConnection = (r: Run): number => sum(r.woke) / r.connections;

const H = 44;
const W = 26;
const STEP = 34;

function bars(r: Run): string {
  const y = (n: number) => (Math.min(n, r.connections) / r.connections) * H;
  const out = r.woke.map((woke, i) => {
    const got = y(r.got[i]);
    const all = Math.max(y(woke), got);
    const x = i * STEP;
    const idle = all - got > 0.4 ? `<rect class="sw-vain" x="${x}" y="${(H - all).toFixed(1)}" width="${W}" height="${(all - got).toFixed(1)}"/>` : "";
    const hit = got > 0.2 ? `<rect class="sw-got" x="${x}" y="${(H - got).toFixed(1)}" width="${W}" height="${got.toFixed(1)}"/>` : "";
    return `${idle}${hit}<line x1="${x}" x2="${x + W}" y1="${H}" y2="${H}"/><text x="${x + W / 2}" y="${H + 11}">${i + 1}</text>`;
  });
  return `<svg viewBox="-1 -1 ${STEP * 8 - STEP + W + 2} ${H + 14}" role="img" aria-label="${r.woke.map((w, i) => `worker ${i + 1} woken ${w} times, got ${r.got[i]}`).join("; ")}">${out.join("")}</svg>`;
}

export function render(herd: Record<string, Run>): string {
  const rows = SETUPS.map(([key, what, flags]) => {
    const r = herd[key];
    return `<div class="sw-row"><p>${what}<br />${key === "accept" ? flags.replace("accept", "<code>accept</code>") : `<code>${flags}</code>`}</p><div class="sw-bars">${bars(r)}</div><p class="sw-n"><b>${perConnection(r).toFixed(1)}</b> woken for each connection</p></div>`;
  });
  return `<p class="sw-key"><span class="sw-k-got"></span> woken, and got the connection<i></i> <span class="sw-k-vain"></span> woken, but got no connection</p>
${rows.join("\n")}
<p class="sw-caption">Recorded: 1,000 connections, one at a time, to eight sleeping workers, numbered in the order in which they were started. A full bar is 1,000.</p>`;
}
