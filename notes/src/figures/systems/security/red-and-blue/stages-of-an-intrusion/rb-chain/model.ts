// The Equifax intrusion of 2017 as a chain of seven steps, and a small rule model of what one
// added control would have changed. The dates and counts come from the public reports; those
// marked "alleged" from a US indictment published in 2020. The effect of a control is
// inferred from them, and `basis` separates what they say from what is assumed.

const day = (iso: string): number => Date.parse(iso) / 86_400_000;
export const DATES = { flaw: "2017-03-07", found: "2017-03-10", scan: "2017-03-15", entry: "2017-05-13", noticed: "2017-07-29", told: "2017-09-07", password: "2017-07-05" } as const;
/** Days from the published flaw. */
export const at = (key: keyof typeof DATES): number => day(DATES[key]) - day(DATES.flaw);

export const OWN = 3;
export const OTHERS = 48;

/** A control prevents a stage, limits it, or raises an alert whose effect depends on the response. */
export type Kind = "closes" | "narrows" | "rings";
export type Id = "scan" | "notice" | "files" | "share" | "wall" | "limit" | "traffic";
export interface Step {
  name: string;
  when: string;
  needed: string;
  left: string;
  id: Id;
  kind: Kind;
  control: string;
  basis: string;
}

export const STEPS: Step[] = [
  {
    name: "Reconnaissance",
    when: "March 10",
    needed: "A flaw published three days earlier, on a portal open to the internet",
    left: "Requests and test commands in the logs",
    id: "scan",
    kind: "rings",
    control: "A vulnerability scan that covers the portal",
    basis: "The FTC says that the scan of March 15 was not configured to search every system. Assumed: a finding would have led to a patch.",
  },
  {
    name: "Initial access",
    when: "May 13",
    needed: "The same flaw, unpatched 67 days after the patch was released",
    left: "Commands run by a web application",
    id: "notice",
    kind: "closes",
    control: "The patch order reaches the portal’s developer",
    basis: "The Senate report says that the developer was not on the mailing list. Assumed: the patch would have kept out these intruders, who entered through this flaw and might have looked for another.",
  },
  {
    name: "Persistence",
    when: "from May 13",
    needed: "A web server that lets a program add pages to the site",
    left: "About 30 new files on the servers",
    id: "files",
    kind: "rings",
    control: "File integrity monitoring on the portal’s servers",
    basis: "The FTC says that it “would have alerted” the company, and the Senate report describes “real-time alerts”. Assumed: the alert is raised on the first day.",
  },
  {
    name: "Discovery",
    when: "from May 13, alleged",
    needed: "A file share that the portal’s servers could read",
    left: "Reads of files that the portal did not need",
    id: "share",
    kind: "narrows",
    control: "No passwords in the file share",
    basis: "GAO says that the passwords let the intruders query the other databases. Assumed: they would have found no other way.",
  },
  {
    name: "Lateral movement",
    when: "by July 5, alleged",
    needed: "Valid passwords, and a network that let the portal connect to databases it did not need",
    left: "Logins from the portal to 48 databases other than its own",
    id: "wall",
    kind: "narrows",
    control: "Network segmentation between the portal and the other databases",
    basis: "GAO says that the lack of segmentation let the intruders reach the other databases. Assumed: the segmentation would have had no gaps.",
  },
  {
    name: "Collection",
    when: "May 13 to July 24, alleged",
    needed: "Databases with no limit on the number of queries",
    left: "About 9,000 queries, of which 265 returned personal data",
    id: "limit",
    kind: "narrows",
    control: "A limit on the number of queries",
    basis: "GAO says that 9,000 was “many more than would be needed for normal operations”. Assumed: the limit would have been low enough to have an effect.",
  },
  {
    name: "Exfiltration",
    when: "from May 13",
    needed: "An outgoing route that was not inspected",
    left: "Encrypted traffic, in small portions, through the inspection device",
    id: "traffic",
    kind: "rings",
    control: "A valid certificate on the traffic inspection device",
    basis: "The House report says that staff saw a suspicious request “almost immediately” after the certificate was renewed. Assumed: an alert would have been raised on the first day.",
  },
];

/** Days between an alert and the response: the portal goes offline, or the flaw is patched. */
export const DELAYS = [0, 7, 30, Infinity] as const;
export interface State {
  on: Id[];
  delay: number;
}
export const start: State = { on: [], delay: 0 };

export type Fate = "as" | "stopped" | "never" | "less" | "short";
export interface Outcome {
  entered: boolean;
  /** Day on which the flaw was patched, if that was before the entry. */
  shut?: number;
  inside: number;
  databases: number;
  limited: boolean;
  /** An alert was raised, or a scan found the flaw, and nobody responded. */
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

/** "files,wall/7", "notice", "" (the recorded outcome), "files/never". */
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
  if (!s.on.length) return { head: "Recorded outcome: 77 days of access, 51 databases within reach.", tail: "Three of the 51 databases belonged to the portal. It did not need the other 48." };
  if (!o.entered) return { head: "No entry on May 13 through this flaw.", tail: `The portal is patched ${o.shut! - at("flaw")} days after the flaw was published and ${at("entry") - o.shut!} days before the entry. Patching does not remove an intruder who entered earlier, so earlier access would still have to be ruled out.` };
  const real = run(start).inside;
  const days = o.inside === real ? "77 days of access" : o.inside === 0 ? "Access ends on the first day" : `${o.inside} days of access instead of 77`;
  const head = `${days}, ${o.databases === OWN ? "3 databases within reach instead of 51" : "51 databases within reach"}${o.limited ? ", fewer query results" : ""}.`;
  const tails: string[] = [];
  if (o.ignored) {
    const rang = [s.on.includes("scan") ? "the scan’s finding" : "", s.on.includes("files") ? "the file alert" : "", s.on.includes("traffic") ? "the traffic alert" : ""].filter(Boolean);
    const said = list(rang);
    tails.push(`${said[0].toUpperCase()}${said.slice(1)} had no effect, because nobody responded.`);
  }
  if (o.inside < real) tails.push(o.inside === 0 ? "The indictment alleges that records were read from a database on the same day." : "Access ends before July 5, the first use of a stolen password that the indictment dates. Earlier uses are possible.");
  if (o.databases === OWN) tails.push("The portal’s own three databases remain within reach.");
  if (o.limited) tails.push("The number of results that a limit would have allowed is unknown.");
  return { head, tail: tails.join(" ") };
}
