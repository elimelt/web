// The IPv4 header's fields, read out of 20 recorded bytes.

export interface Field { name: string; bits: number; value: string }

const dotted = (n: number): string => [24, 16, 8, 0].map((s) => (n >>> s) & 255).join(".");
const hex = (n: number): string => n.toString(16).padStart(4, "0");

export const FIELDS: [string, number, (n: number) => string][] = [
  ["Version", 4, String],
  ["IHL", 4, String],
  ["DSCP", 6, String],
  ["ECN", 2, String],
  ["Total length", 16, (n) => `${n} bytes`],
  ["Identification", 16, hex],
  ["Flags", 3, (n) => (n === 2 ? "DF" : n === 1 ? "MF" : String(n))],
  ["Fragment offset", 13, String],
  ["TTL", 8, String],
  ["Protocol", 8, (n) => (n === 17 ? "17, UDP" : String(n))],
  ["Header checksum", 16, hex],
  ["Source address", 32, dotted],
  ["Destination address", 32, dotted],
];

export function read(bytes: string): Field[] {
  const bits = [...bytes].map((c) => parseInt(c, 16).toString(2).padStart(4, "0")).join("");
  let at = 0;
  return FIELDS.map(([name, width, show]) => {
    const value = show(parseInt(bits.slice(at, at + width), 2));
    at += width;
    return { name, bits: width, value };
  });
}

/** Ones' complement sum over the header's 16-bit words; ffff when the checksum holds. */
export function sum(bytes: string): number {
  let s = 0;
  for (let i = 0; i < bytes.length; i += 4) s += parseInt(bytes.slice(i, i + 4), 16);
  while (s > 0xffff) s = (s & 0xffff) + (s >>> 16);
  return s;
}
