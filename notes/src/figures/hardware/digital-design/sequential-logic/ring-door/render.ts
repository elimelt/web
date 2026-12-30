// Markup for the RingDoor figure: a ring of two inverters, and the same ring
// with a door in it. Still.
const Y = 40;
const BACK = 82;

const inverter = (x: number) =>
  `<path d="M${x} ${Y - 15}L${x + 28} ${Y}L${x} ${Y + 15}Z"/><circle cx="${x + 31.5}" cy="${Y}" r="3.5"/>`;
const text = (x: number, y: number, s: string, c = "") => `<text x="${x}" y="${y}" text-anchor="middle"${c ? ` class="${c}"` : ""}>${s}</text>`;

export function render(): string {
  return `<svg viewBox="0 0 420 116" role="img" aria-label="Left: two inverters in a ring, one wire at 1 and the other at 0. Right: the same ring with a switch that connects it either to D or to its own end.">
<path d="M32 ${Y}H44M79 ${Y}H98M133 ${Y}H146V${BACK}H32V${Y}"/>${inverter(44)}${inverter(98)}
${text(89, Y - 6, "1", "rd-bit")}${text(89, BACK - 6, "0", "rd-bit")}
${text(89, 108, "a ring: holds its bit")}
<path d="M204 ${Y}H221M260 ${Y}H272M307 ${Y}H324M359 ${Y}H396M374 ${Y}V${BACK}H212V${Y + 28}H221"/>
<path class="rd-arm" d="M227 ${Y}H254"/><path class="rd-dash" d="M241 14V${Y - 5}"/>
<circle cx="224" cy="${Y}" r="3"/><circle cx="224" cy="${Y + 28}" r="3"/><circle cx="257" cy="${Y}" r="3"/>
${inverter(272)}${inverter(324)}
${text(241, 9, "clock")}${text(196, Y + 4, "D", "rd-bit")}${text(405, Y + 4, "Q", "rd-bit")}
${text(300, 108, "a latch: the ring with a switch")}
</svg>`;
}
