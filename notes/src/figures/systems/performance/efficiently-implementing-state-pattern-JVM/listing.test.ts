import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const NOTE = "content/systems/performance/efficiently-implementing-state-pattern-JVM";
const DIR = `${NOTE}-experiments`;
const read = (name: string) => readFileSync(`${DIR}/${name}`, "utf8");
const page = readFileSync(`${NOTE}.mdx`, "utf8");

const hasJava = (() => {
  try {
    execFileSync("javac", ["-version"], { stdio: "ignore" });
    return existsSync("/bin/sh");
  } catch {
    return false;
  }
})();

const part = (out: string, name: string) => out.split(`== ${name}\n`)[1].split("== ")[0].trim();

test("the printed listing and output are the sketch's own", { skip: !hasJava && "no JDK here" }, () => {
  const out = execFileSync("sh", [`${DIR}/run.sh`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  for (const name of ["CountMoves", "Stalled", "Regress"]) assert.equal(part(out, name), part(read("counts.txt"), name));
  // The four-thread counts change from run to run. What a compareAndSet claims, it keeps.
  for (const l of part(out, "Cycling").split("\n").filter((l) => l.includes("Cas"))) {
    const [, claimed, kept] = l.match(/claimed (\d+), kept (\d+)/)!;
    assert.equal(claimed, kept);
  }
});

test("the page quotes the recorded counts and the log", () => {
  assert.ok(page.includes(part(read("counts.txt"), "Stalled")));
  assert.ok(page.includes(read("recorded-log.txt").trim()));
  const range = (name: string) => {
    const kept = part(read("counts.txt"), "Cycling").split("\n").filter((l) => l.startsWith("4") && l.includes(name)).map((l) => Number(l.match(/kept (\d+)/)![1]) / 1e6);
    assert.equal(kept.length, 10);
    return [Math.min(...kept), Math.max(...kept)];
  };
  const say = (name: string, digits: number) => `${range(name).map((n) => n.toFixed(digits)).join(" to ")} million`;
  for (const words of [say("Plain", 1), say("Volatile", 1), say("Cas", 1)]) assert.ok(page.includes(words), words);
});
