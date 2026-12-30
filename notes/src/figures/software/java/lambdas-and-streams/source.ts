// Reads one method out of LoopsAndStreams.java, so what the page prints is
// what was run. Used while the page is built and by the tests.
import { readFileSync } from "node:fs";

const FILE = "content/software/java/lambdas-and-streams-experiments/LoopsAndStreams.java";
const lines = readFileSync(FILE, "utf8").split("\n");

/** The method's lines, moved to the left edge; `body` leaves out its signature and last brace. */
export function method(name: string, body = false): string {
  const from = lines.findIndex((l) => l.startsWith("    static ") && l.includes(` ${name}(`));
  if (from < 0) throw new Error(`no method ${name} in ${FILE}`);
  const to = lines.indexOf("    }", from);
  const cut = body ? lines.slice(from + 1, to).map((l) => l.slice(8)) : lines.slice(from, to + 1).map((l) => l.slice(4).replace(/^static /, ""));
  return cut.join("\n");
}
