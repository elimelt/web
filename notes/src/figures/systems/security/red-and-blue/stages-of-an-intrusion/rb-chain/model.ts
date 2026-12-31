// The Equifax intrusion of 2017 in seven stages. Dates, counts and findings come from the
// public reports; those marked "alleged" come from a US indictment published in 2020.

const day = (iso: string): number => Date.parse(iso) / 86_400_000;
export const DATES = { flaw: "2017-03-07", found: "2017-03-10", scan: "2017-03-15", entry: "2017-05-13", noticed: "2017-07-29", told: "2017-09-07" } as const;
/** Days from the published flaw. */
export const at = (key: keyof typeof DATES): number => day(DATES[key]) - day(DATES.flaw);

export type Kind = "preventive" | "limiting" | "detective";
export interface Step {
  name: string;
  when: string;
  needed: string;
  left: string;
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
    kind: "detective",
    control: "A vulnerability scan that covers the portal",
    basis: "FTC: the scan of March 15 was not configured to search every system.",
  },
  {
    name: "Initial access",
    when: "May 13",
    needed: "The same flaw, unpatched 67 days after the patch was released",
    left: "Commands run by a web application",
    kind: "preventive",
    control: "A patch order that reaches the portal’s developer",
    basis: "Senate: the developer was not on the mailing list.",
  },
  {
    name: "Persistence",
    when: "from May 13",
    needed: "A web server that lets a program add pages to the site",
    left: "About 30 new files on the servers",
    kind: "detective",
    control: "File integrity monitoring on the portal’s servers",
    basis: "FTC: it “would have alerted” the company to unauthorized activity.",
  },
  {
    name: "Discovery",
    when: "from May 13, alleged",
    needed: "A file share that the portal’s servers could read",
    left: "Reads of files that the portal did not need",
    kind: "limiting",
    control: "No passwords in the file share",
    basis: "GAO: the unencrypted passwords gave access beyond the portal’s own databases.",
  },
  {
    name: "Lateral movement",
    when: "by July 5, alleged",
    needed: "Valid passwords, and a network that let the portal connect to databases it did not need",
    left: "Logins from the portal to 48 databases other than its own",
    kind: "limiting",
    control: "Network segmentation between the portal and the other databases",
    basis: "GAO: the databases were not isolated from each other.",
  },
  {
    name: "Collection",
    when: "May 13 to July 24, alleged",
    needed: "Databases with no limit on the number of queries",
    left: "About 9,000 queries, of which 265 returned personal data",
    kind: "limiting",
    control: "A limit on the frequency of queries",
    basis: "GAO: 9,000 was “many more than would be needed for normal operations”.",
  },
  {
    name: "Exfiltration",
    when: "from May 13",
    needed: "An outgoing route that was not inspected",
    left: "Encrypted traffic, in small portions, through the inspection device",
    kind: "detective",
    control: "A valid certificate on the traffic inspection device",
    basis: "House: a suspicious request appeared “almost immediately” after the certificate was renewed.",
  },
];
