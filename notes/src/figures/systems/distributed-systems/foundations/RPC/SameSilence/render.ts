// Four histories of one call. The client's half is drawn by the same code with
// no arguments, because it is the same in all four.

const W = 164;
const H = 176;
const CLIENT = 30;
const SERVER = 122;
const SEND = 34;
const ARRIVE = 50;
const LIMIT = 140;

const line = (x1: number, y1: number, x2: number, y2: number, cls: string) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${cls}"/>`;
const cross = (x: number, y: number) => `<path class="cross" d="M${x - 5} ${y - 5} L${x + 5} ${y + 5} M${x + 5} ${y - 5} L${x - 5} ${y + 5}"/>`;
const paid = (y: number) => `<circle class="paid" cx="${SERVER}" cy="${y}" r="5"/><text class="paid" x="${SERVER + 9}" y="${y + 4}">pays</text>`;
const arrived = line(CLIENT + 15, SEND + 3, SERVER - 6, ARRIVE - 1, "msg") + `<path class="head" d="M${SERVER - 1} ${ARRIVE} l-8 -5 l-1 7 Z"/>`;

const client = `<rect class="view" x="8" y="0" width="${CLIENT + 7}" height="${H}"/><text x="${CLIENT - 3}" y="14" text-anchor="middle">client</text>${line(CLIENT, 22, CLIENT, LIMIT, "lane")}${line(CLIENT, SEND, CLIENT + 15, SEND + 3, "msg")}<circle class="dot" cx="${CLIENT}" cy="${SEND}" r="3"/>${line(CLIENT - 8, LIMIT, CLIENT + 8, LIMIT, "limit")}<text x="${CLIENT - 3}" y="${LIMIT + 18}" text-anchor="middle">0.2 s</text>`;
const server = `<text x="${SERVER}" y="14" text-anchor="middle">server</text>`;

export const HISTORIES: { title: string; balance: string; paid: boolean; draw: string }[] = [
  {
    title: "The request was lost",
    balance: "100",
    paid: false,
    draw: line(SERVER, 22, SERVER, LIMIT + 22, "lane") + line(CLIENT + 15, SEND + 3, 76, SEND + 9, "msg") + cross(80, SEND + 10),
  },
  {
    title: "The server died before paying",
    balance: "100",
    paid: false,
    draw: line(SERVER, 22, SERVER, 72, "lane") + arrived + cross(SERVER, 76),
  },
  {
    title: "The reply was lost",
    balance: "70",
    paid: true,
    draw: line(SERVER, 22, SERVER, LIMIT + 22, "lane") + arrived + paid(76) + line(SERVER, 92, 81, 99, "msg") + cross(76, 100),
  },
  {
    title: "The server is slow",
    balance: "100, soon 70",
    paid: true,
    draw: line(SERVER, 22, SERVER, LIMIT + 22, "lane") + arrived + line(SERVER, ARRIVE, SERVER, LIMIT + 14, "busy") + paid(LIMIT + 14),
  },
];

export const render = (): string =>
  HISTORIES.map(
    (h) =>
      `<div class="one"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${h.title}. The client sends, then hears nothing for 0.2 seconds.">${client}${server}${h.draw}</svg><p><b>${h.title}</b> Ana has ${h.balance}.</p></div>`,
  ).join("");
