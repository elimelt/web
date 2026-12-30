// Medians for the start time drawing: node start_time.ts writes its data.json.
import { readFileSync, writeFileSync } from "node:fs";
import { held, start, type Row } from "../../../../../src/figures/systems/operating-systems/kernels-and-processes/3-the-programming-interface/start-time/model.ts";

const rows: Row[] = readFileSync(new URL("./spawn_results.jsonl", import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const sizes = [...new Set(rows.filter((r) => !r.huge).map((r) => r.mib))].sort((a, b) => a - b);
const ms = (v: number) => Number(v.toFixed(2));
const points = sizes.map((mib) => ({ mib: held(mib), fork: ms(start(rows, "fork+exec", mib)), spawn: ms(start(rows, "posix_spawn", mib)), vfork: ms(start(rows, "vfork+exec", mib)) }));
writeFileSync(new URL("../../../../../src/figures/systems/operating-systems/kernels-and-processes/3-the-programming-interface/start-time/data.json", import.meta.url), `${JSON.stringify({ points }, null, 1)}\n`);
console.log(points);
const at = (m: Parameters<typeof start>[1], h: number, f?: "call_median_us") => ms(start(rows, m, 1024, h, f));
console.log("1 GiB, fork call alone", at("fork+exec", 0, "call_median_us"), "fork and _exit", at("fork+_exit", 0));
if (rows.some((r) => r.huge)) console.log("1 GiB in 2 MiB pages: fork, exec", at("fork+exec", 1), "posix_spawn", at("posix_spawn", 1));
