// Finds the two costs that weren't measured, from what the program received:
//   node fit.ts <interrupt us> <kernel us per packet>
// The program's work comes from the runs in which it polled, at rates it can't
// keep up with; the interrupt's lag from the runs in which the kernel went first.
import { readdirSync, readFileSync } from "node:fs";
import { run } from "../../../../../src/figures/systems/networks/linux-stack/interrupts-and-polling/receiver/model.ts";

const [interrupt, kernel] = process.argv.slice(2).map(Number);
const dir = new URL("data/", import.meta.url);
const lines = readdirSync(dir).filter((f) => f.startsWith("shared")).flatMap((f) => readFileSync(new URL(f, dir), "utf8").trim().split("\n").map((l) => JSON.parse(l)));
const median = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];
const got = (how: string) =>
  [...new Set(lines.filter((d) => d.how === how).map((d) => d.asked as number))].sort((a, b) => a - b).map((asked) => {
    const runs = lines.filter((d) => d.how === how && d.asked === asked && d.sent / d.secs > 0.97 * asked);
    return [asked, median(runs.map((d) => d.got / d.secs)), median(runs.map((d) => d.ipi / d.secs)), runs.length] as const;
  }).filter((r) => r[3]);
const top = median(got("program").filter(([asked]) => asked >= 4e5).map(([, n]) => n));
const program = 1e6 / top - kernel;
let best = [Infinity, 0];
const seen = got("kernel").filter(([asked]) => asked <= 1e6);
for (let lag = 0; lag <= 15; lag += 0.5) {
  const cost = { interrupt, kernel, program, lag };
  const miss = seen.reduce((s, [asked, n]) => { const r = run("poll", asked, { cost }); return s + (r.delivered / r.time * 1e6 - n) ** 2; }, 0);
  if (miss < best[0]) best = [miss, lag];
}
const cost = { interrupt, kernel, program, lag: best[1] };
console.log(cost);
for (const [how, mode] of [["kernel", "poll"], ["program", "ask"]] as const)
  for (const [asked, n, ints, k] of got(how)) {
    const r = run(mode, asked, { cost, time: 200000 });
    console.log(how, asked, "received", Math.round(n), "model", Math.round((r.delivered / r.time) * 1e6), "| interrupts", Math.round(ints), "model", Math.round((r.interrupts / r.time) * 1e6), `| ${k} runs`);
  }
