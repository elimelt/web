import { HOURS, PHONES, RULES, START, clock, events, onList, standing, type Phone, type RuleId, type State } from "./model.ts";

const NAME: Record<RuleId, [string, string]> = {
  add: ["Add wins", "a remove cancels only the adds its phone had received"],
  remove: ["Remove wins", "an add counts only if its phone had received every remove"],
  last: ["Last writer wins", "the event with the latest time decides"],
  final: ["Remove is final", "after one remove, no add counts"],
};
const at = (p: Phone, h: number) => `${9 + h}:${p === "Iris" ? "00" : "30"}`;

export function cellHtml(s: State, p: Phone, h: number): string {
  const es = events(s);
  const e = es.find((x) => x.who === p && x.hour === h);
  if (!e) return `<span class="tr-none">nothing</span>`;
  const cancelled = e.act === "add" && !standing(es).includes(e);
  return `<span class="tr-${e.act}${cancelled ? " tr-cancelled" : ""}">${e.act}</span> <span class="tr-time">${clock(e.stamp)}</span>`;
}
export const cellLabel = (s: State, p: Phone, h: number) => `${p}, ${at(p, h)}: ${s.acts[p][h] ?? "nothing"}. Press to change.`;
export const joinHtml = (on: boolean) => `<span aria-hidden="true">${on ? "⇅" : "✕"}</span><span class="tr-word">${on ? "online" : "offline"}</span>`;

export function verdictsHtml(s: State): string {
  const es = events(s);
  return RULES.map((r) => {
    const on = onList(r, es);
    return `<tr><th scope="row"><b>${NAME[r][0]}</b> <span>${NAME[r][1]}</span></th><td class="${on ? "tr-on" : "tr-off"}">${on ? "on the list" : "not on it"}</td></tr>`;
  }).join("");
}

export function render(): string {
  const s = START;
  const row = (p: Phone) => `<b class="${p.toLowerCase()}-name tr-who-${p.toLowerCase()}">${p}</b>` + Array.from({ length: HOURS }, (_, h) =>
    `<button type="button" class="tr-cell tr-${p.toLowerCase()}" style="grid-column:${2 * h + 1}" data-phone="${p}" data-hour="${h}" aria-label="${cellLabel(s, p, h)}" disabled>${cellHtml(s, p, h)}</button>`).join("");
  const join = (h: number) => `<button type="button" class="tr-join${s.heard[h] ? "" : " tr-cut"}" style="grid-column:${2 * h + 2}" data-join="${h}" aria-pressed="${s.heard[h]}" aria-label="Connected after hour ${h + 1}" disabled>${joinHtml(s.heard[h])}</button>`;
  return `<div class="tr-run">${row("Iris")}${join(0)}${join(1)}${row("Omar")}</div>
  <label class="tr-slow"><input type="checkbox" name="slow" disabled> Omar’s clock is two hours slow</label>
  <table><caption>After both phones have received all events, the tent is</caption><tbody data-part="verdicts" aria-live="polite">${verdictsHtml(s)}</tbody></table>`;
}
export { PHONES };
