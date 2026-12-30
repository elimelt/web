import { START, answers, type Input, type Key } from "./model.ts";

const three = (v: number): string => (v === 0 ? "0" : v >= 1e6 ? v.toExponential(1) : v >= 100 ? Math.round(v).toLocaleString("en-US") : v >= 0.001 ? String(Number(v.toPrecision(3))) : v.toExponential(1));

export function show(key: Key, input: Input): string {
  const v = answers(input)[key];
  if (!Number.isFinite(v)) return "no limit";
  if (key === "load" || key === "erlang") return v > 0 && v < 0.001 ? "< 0.1%" : `${Number((v * 100).toPrecision(3))}%`;
  return key === "present" ? `${three(v)} jobs` : `${three(v)} ms`;
}

const FIELDS: [keyof Input, string, string, string][] = [
  ["rate", "Jobs per second", "λ", 'min="0" max="1000000" step="any"'],
  ["size", "Mean service, ms", "S", 'min="0" max="1000000" step="any"'],
  ["servers", "Servers", "c", 'min="1" max="1000" step="1"'],
  ["cv2", "Spread of sizes", "C²ₛ", 'min="0" max="1000" step="any"'],
  ["ca2", "Spread of gaps", "C²ₐ", 'min="0" max="1000" step="any"'],
];

export const render = (): string =>
  FIELDS.map(([k, words, sign, rest]) => `<label><span>${words} <i>${sign}</i></span><input type="number" inputmode="decimal" name="${k}" value="${START[k]}" ${rest} disabled></label>`).join("");
