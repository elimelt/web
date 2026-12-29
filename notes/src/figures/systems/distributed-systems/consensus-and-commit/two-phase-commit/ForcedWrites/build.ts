// Writes verdicts.json: every setting's verdict, with each story stored once.
// Run: node build.ts
import { writeFileSync } from "node:fs";
import { allSettings, judge, keyOf } from "./model.ts";

const stories: { lines: string[]; lost?: string }[] = [];
const settings: Record<string, number> = {};
let most = 0;
for (const s of allSettings()) {
  const v = judge(s);
  if (v.safe) {
    settings[keyOf(s)] = -1;
    most = Math.max(most, v.states);
    continue;
  }
  const story = { lines: v.story!, lost: v.lost };
  let i = stories.findIndex((o) => JSON.stringify(o) === JSON.stringify(story));
  if (i < 0) i = stories.push(story) - 1;
  settings[keyOf(s)] = i;
}
writeFileSync(new URL("verdicts.json", import.meta.url), JSON.stringify({ most, stories, settings }) + "\n");
console.log(stories, most);
