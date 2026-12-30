// The three op-amp circuits that cover most uses, with node voltages for one
// input each. Still drawings.

import { dot, drawing, ground, opamp, pins, resistor, si, terminal, text, wire, type Point } from "#lib/schematic.ts";

/** Solves an ideal op-amp with a very large but finite gain, on ohms. */
export function output(kind: "inverting" | "plain" | "follower", vin: number, rin = 1e4, rf = 1e5, gain = 1e9): number {
  if (kind === "follower") return (vin * gain) / (1 + gain);
  const share = rin / (rin + rf);
  return kind === "plain" ? (vin * gain) / (1 + gain * share) : (-vin * (1 - share) * gain) / (1 + gain * share);
}

const at: Point = [150, 92];
const { minus, plus, out } = pins("opamp", at);
const Y = 34;
const END: Point = [226, out[1]];
const blue = (p: Point, s: string, anchor: "start" | "middle" | "end" = "middle"): string => text(p, s, { role: "volts", anchor, bold: true });

const inverting = (): string =>
  drawing(
    [0, 16, 240, 124],
    `Inverting amplifier: 0.2 volts through 10 kilohms, 100 kilohms back from the output, ${si(output("inverting", 0.2), "V")} out.`,
    terminal([14, minus[1]]),
    resistor([14, minus[1]], [88, minus[1]], { label: "R_{in} 10 kΩ" }),
    wire([88, minus[1]], minus),
    dot([88, minus[1]]),
    wire([88, minus[1]], [88, Y]),
    resistor([88, Y], [208, Y], { label: "R_f 100 kΩ" }),
    wire([208, Y], [208, out[1]]),
    dot([208, out[1]]),
    opamp(at),
    wire(plus, [100, plus[1]], [100, 122]),
    ground([100, 122]),
    wire(out, END),
    terminal(END),
    blue([4, minus[1] + 20], "0.2 V", "start"),
    blue([82, minus[1] + 18], "0 V", "end"),
    blue([236, out[1] + 20], si(output("inverting", 0.2), "V"), "end"),
  );

const plain = (follow: boolean): string =>
  drawing(
    [0, 48, 240, 124],
    follow ? "Follower: the output is wired to the inverting input, 0.2 volts in and out." : `Non-inverting amplifier: 0.2 volts on the plus input, 100 kilohms from output to minus input, 10 kilohms from there to ground, ${si(output("plain", 0.2), "V")} out.`,
    opamp(at, { plusOnTop: true }),
    terminal([34, minus[1]]),
    wire([34, minus[1]], minus),
    wire(plus, [92, plus[1]], [92, 144]),
    follow ? wire([92, 144], [208, 144]) : `${dot([92, 144])}${resistor([92, 144], [208, 144], { label: "R_f 100 kΩ", side: "below" })}${resistor([92, 144], [28, 144], { label: "R_{in} 10 kΩ" })}${wire([28, 144], [14, 144])}${ground([14, 144])}`,
    wire([208, 144], [208, out[1]]),
    dot([208, out[1]]),
    wire(out, END),
    terminal(END),
    blue([32, minus[1] - 18], "0.2 V"),
    blue([86, plus[1] + 2], "0.2 V", "end"),
    blue([238, out[1] - 18], follow ? "0.2 V" : si(output("plain", 0.2), "V"), "end"),
  );

const i = (letter: string, sub: string): string => `<i>${letter}</i><sub>${sub}</sub>`;
const ratio = `${i("R", "f")}/${i("R", "in")}`;
const lines = (...facts: string[]): string => facts.map((f) => `<span>${f}</span>`).join("");
export const render = (): string =>
  [
    [inverting(), "Inverting", lines(`Gain −${ratio} = −10`, `Input resistance ${i("R", "in")}`, "Bandwidth GBW/11")],
    [plain(false), "Non-inverting", lines(`Gain 1 + ${ratio} = 11`, "Input resistance almost infinite", "Bandwidth GBW/11")],
    [plain(true), "Follower", lines("Gain 1, to drive a heavy load", "Input resistance almost infinite", "Bandwidth GBW")],
  ]
    .map(([svg, name, words]) => `<div>${svg}<p><b>${name}</b>${words}</p></div>`)
    .join("");
