// The frames Linux recorded (…-experiments/frames.json), in the order the figure offers them.
import data from "../../../../../../content/systems/networks/0-foundation/1-network-components-and-protocols-experiments/frames.json" with { type: "json" };

const bytes = (hex: string): number[] => hex.match(/../g)!.map((h) => parseInt(h, 16));

export const FRAMES: number[][] = [data.frames.dns, data.frames.web, data.frames.ping, data.frames.tunnel, data.frames.arp].map(bytes);
export const FIRST_CABLE: number[] = bytes(data.dns_first_cable);
