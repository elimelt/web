// Writes the runs the three figures show, so that the page doesn't have to
// simulate a quarter of a million requests each time a control moves:
//   node src/figures/<path>/data.ts
// The tests run a sample of them again and compare.
import { writeFileSync } from "node:fs";
import * as outage from "./Outage/model.ts";
import * as line from "./Line/model.ts";
import * as changes from "./Changes/model.ts";

const write = (figure: string, data: unknown) => writeFileSync(new URL(`./${figure}/data.json`, import.meta.url), JSON.stringify(data) + "\n");

const only = process.argv[2];
if (!only || only === "Outage") write("Outage", outage.compute());
if (!only || only === "Line") write("Line", line.compute());
if (!only || only === "Changes") write("Changes", changes.compute());
