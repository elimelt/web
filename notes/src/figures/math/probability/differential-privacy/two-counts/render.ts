// Still: the chance of each printed number if the true count is 40 or 41, eps = 1/2.

import { noiseChance } from "../model.ts";

export const EPS = 0.5;
export const FROM = 33;
export const TO = 48;
const COLUMNS = TO - FROM + 1;
const PEAK = 0.26;

export function render(): string {
  const bar = (n: number, truth: number) => {
    const h = (noiseChance(n - truth, EPS) / PEAK) * 100;
    return `<i class="${truth === 41 ? "is-yes" : "is-no"}" style="height:${h.toFixed(2)}%"></i>`;
  };
  const columns = Array.from({ length: COLUMNS }, (_, i) => FROM + i)
    .map((n) => `<div class="tc-col${n === 41 ? " tc-cut" : ""}"><div class="tc-pair">${bar(n, 40)}${bar(n, 41)}</div><span>${n}</span></div>`)
    .join("");
  const ratio = Math.exp(EPS).toFixed(2);
  return `<div class="tc-heads" aria-hidden="true"><p>40 or less: <b class="is-no">${ratio} times</b> likelier if the truth is 40</p><p>41 or more: <b class="is-yes">${ratio} times</b> likelier if the truth is 41</p></div>
<div class="tc-plot" role="img" aria-label="Probability of each published number from ${FROM} to ${TO}. Every number up to 40 is ${ratio} times as likely when the true count is 40, every number from 41 on is ${ratio} times as likely when it is 41.">${columns}</div>
<p class="tc-axis" aria-hidden="true">number published</p>
<p class="tc-key"><span><i class="is-no"></i>true count 40: the employee doesn't earn over 100,000</span> <span><i class="is-yes"></i>true count 41: the employee does</span></p>`;
}
