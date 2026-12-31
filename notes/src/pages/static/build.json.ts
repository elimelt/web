import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

/** The commit the pages were built from, which changes exported from a page name. */
function commit(): string {
  // On a pull request GitHub builds a merge that no branch holds; the branch's own last commit is findable.
  if (process.env.GITHUB_EVENT_NAME === "pull_request") {
    const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH!, "utf8"));
    return event.pull_request.head.sha;
  }
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
}

export const GET = () => new Response(JSON.stringify({ commit: commit() }), { headers: { "content-type": "application/json" } });
