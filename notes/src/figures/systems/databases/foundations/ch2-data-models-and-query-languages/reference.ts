// What SQLite and check.py say, for the tests beside each model.
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "../../../../../../content/systems/databases/foundations/ch2-data-models-and-query-languages-experiments/page");
const python = (file: string, input = "", ...args: string[]) => JSON.parse(execFileSync("python3", ["-B", join(dir, file), ...args], { encoding: "utf8", input, maxBuffer: 1e8 }));

export const reference = () => python("check.py");
/** The rows each SQL statement returns on the page's shop. */
export const runSql = (sql: string[]): unknown[][][] => python("run.py", JSON.stringify(sql));
/** Whether the counts of rows that the timed queries visit agree with SQLite's, and the printed ones are the timed ones. */
export const timedRows = (): boolean => python("rows.py", "", "--check");
