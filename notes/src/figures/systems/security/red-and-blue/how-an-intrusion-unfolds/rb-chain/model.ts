// The Equifax intrusion of 2017 as a chain of seven steps, and a small rule model
// of what one missing defence would have changed. The dates and counts
// come from the public reports; those marked "alleged" from a US indictment published in 2020. What follows from a defence is a reading of them,
// and `basis` says which part of it is theirs.

const day = (iso: string): number => Date.parse(iso) / 86_400_000;
export const DATES = { flaw: "2017-03-07", found: "2017-03-10", scan: "2017-03-15", entry: "2017-05-13", noticed: "2017-07-29", told: "2017-09-07", password: "2017-07-05" } as const;
/** Days from the published flaw. */
export const at = (key: keyof typeof DATES): number => day(DATES[key]) - day(DATES.flaw);

export const OWN = 3;
export const OTHERS = 48;

/** A defence closes a step, narrows it, or rings an alarm that is worth what somebody does next. */
export type Kind = "closes" | "narrows" | "rings";
export type Id = "scan" | "notice" | "files" | "share" | "wall" | "limit" | "traffic";
export interface Step {
  name: string;
  when: string;
  needed: string;
  left: string;
  id: Id;
  kind: Kind;
  defence: string;
  basis: string;
}

export const STEPS: Step[] = [
  {
    name: "Find",
    when: "10 March",
    needed: "A flaw that had been public for three days, on a portal that anyone could reach",
    left: "Requests and test commands in the logs",
    id: "scan",
    kind: "rings",
    defence: "The company’s own scan finds the portal",
    basis: "The FTC says that the scan of 15 March was not set up to search everything. That somebody would then have patched is this note’s reading.",
  },
  {
    name: "Get in",
    when: "13 May",
    needed: "The same flaw, still open 67 days after the patch came out",
    left: "Commands run by a web application",
    id: "notice",
    kind: "closes",
    defence: "The order to patch reaches the portal’s developer",
    basis: "The Senate report says that the developer was not on the mailing list. That the patch would have shut out these intruders is this note’s reading: they came in by that flaw, and might have looked for another.",
  },
  {
    name: "Stay",
    when: "from 13 May",
    needed: "A web server that lets a program add pages to the site",
    left: "About 30 new files on the servers",
    id: "files",
    kind: "rings",
    defence: "An alarm on changed files",
    basis: "The FTC says that it “would have alerted” the company, and the Senate report speaks of “real-time alerts”. That it rings on the first day is this note’s reading.",
  },
  {
    name: "Look around",
    when: "from 13 May, alleged",
    needed: "A file share that the portal’s servers could read",
    left: "Reads of files that the portal had no use for",
    id: "share",
    kind: "narrows",
    defence: "No passwords in that share",
    basis: "GAO says that the passwords let the intruders query the other databases. That they would have found no second way is this note’s assumption.",
  },
  {
    name: "Move",
    when: "by 5 July, alleged",
    needed: "Passwords that worked, and a network that let the portal reach databases it had no business with",
    left: "Sign-ins from the portal to 48 databases that were not its own",
    id: "wall",
    kind: "narrows",
    defence: "A wall between the portal and the other databases",
    basis: "GAO says that the missing wall let the intruders reach the other databases. That a wall would have had no gap is this note’s assumption.",
  },
  {
    name: "Collect",
    when: "13 May to 24 July, alleged",
    needed: "Databases that answer any number of questions",
    left: "About 9,000 queries, of which 265 returned personal data",
    id: "limit",
    kind: "narrows",
    defence: "A limit on the number of queries",
    basis: "GAO says that 9,000 was “many more than would be needed for normal operations”. That a limit would have been set low enough to matter is this note’s assumption.",
  },
  {
    name: "Take out",
    when: "from 13 May",
    needed: "A way out that nobody was looking into",
    left: "Encrypted traffic, in small portions, through the inspection device",
    id: "traffic",
    kind: "rings",
    defence: "A valid certificate, so that the traffic is inspected",
    basis: "Once the certificate was renewed, staff saw a suspicious request “almost immediately”, says the House report. That it would have rung on the first day is this note’s reading.",
  },
];

/** Days between an alarm and the act that ends it: the portal goes offline, or the hole is patched. */
export const DELAYS = [0, 7, 30, Infinity] as const;
export interface State {
  on: Id[];
  delay: number;
}
export const start: State = { on: [], delay: 0 };

export type Fate = "as" | "stopped" | "never" | "less" | "short";
export interface Outcome {
  entered: boolean;
  /** Day on which the hole was shut, if it was shut before anybody came in. */
  shut?: number;
  inside: number;
  databases: number;
  limited: boolean;
  /** An alarm rang, or a scan found something, and nobody did anything. */
  ignored: boolean;
  fates: Fate[];
}

export function run(s: State): Outcome {
  const on = (id: Id) => s.on.includes(id);
  const acts = Number.isFinite(s.delay);
  const patched = [on("notice") ? at("found") + 1 : Infinity, on("scan") && acts ? at("scan") + s.delay : Infinity];
  const shut = Math.min(...patched);
  const ignored = !acts && (on("scan") || on("files") || on("traffic"));
  if (shut < at("entry")) return { entered: false, shut, inside: 0, databases: 0, limited: false, ignored, fates: ["as", "stopped", "never", "never", "never", "never", "never"] };

  const real = at("noticed") - at("entry");
  const inside = acts && (on("files") || on("traffic")) ? Math.min(real, s.delay) : real;
  const narrow = on("share") || on("wall");
  const limited = on("limit");
  const rest: Fate = inside < real ? "short" : "as";
  return {
    entered: true,
    inside,
    databases: narrow ? OWN : OWN + OTHERS,
    limited,
    ignored,
    fates: ["as", "as", rest, on("share") ? "less" : rest, narrow ? "stopped" : rest, narrow || limited ? "less" : rest, narrow || limited ? "less" : rest],
  };
}

/** "files,wall/7", "notice", "" (as it happened), "files/never". */
export function parse(text: string): State | undefined {
  const [ids, d = "0"] = text.split("/");
  const on = ids.split(",").filter(Boolean) as Id[];
  const delay = d === "never" ? Infinity : Number(d);
  if (on.some((id) => !STEPS.some((x) => x.id === id)) || !(DELAYS as readonly number[]).includes(delay)) return undefined;
  return { on, delay };
}

const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** One or two sentences on what the state amounts to. */
export function says(s: State): { head: string; tail: string } {
  const o = run(s);
  if (!s.on.length) return { head: "As it happened: 77 days inside, 51 databases in reach.", tail: "Below is what each step used, what it left behind, and one defence that was missing. Switch any of them on." };
  if (!o.entered) return { head: "Nobody comes in on 13 May, at least not this way.", tail: `The hole is shut ${o.shut! - at("flaw")} days after the flaw was published and ${at("entry") - o.shut!} days before it was used. A patch puts nobody out, so whoever had come in earlier would still have to be looked for.` };
  const real = run(start).inside;
  const days = o.inside === real ? "Still 77 days inside" : o.inside === 0 ? "Out on the first day" : `${o.inside} days inside instead of 77`;
  const head = `${days}, ${o.databases === OWN ? "with 3 databases in reach instead of 51" : "with 51 databases in reach"}${o.limited ? " and fewer answers from them" : ""}.`;
  const tails: string[] = [];
  if (o.ignored) {
    const rang = [s.on.includes("scan") ? "the scan’s finding" : "", s.on.includes("files") ? "the alarm on changed files" : "", s.on.includes("traffic") ? "the alarm on the traffic" : ""].filter(Boolean);
    const said = list(rang);
    tails.push(`${said[0].toUpperCase()}${said.slice(1)} changed nothing, because nobody acted.`);
  }
  if (o.inside < real) tails.push(o.inside === 0 ? "The indictment has them reading records from a database on that same day." : "They are out before 5 July, the first use of a stolen password that the indictment dates. There may have been earlier ones.");
  if (o.databases === OWN) tails.push("The portal’s own three were still open to them.");
  if (o.limited) tails.push("How many answers a limit would have let through isn’t known.");
  return { head, tail: tails.join(" ") };
}
