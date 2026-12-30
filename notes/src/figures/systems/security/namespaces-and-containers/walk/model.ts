// cap_capable_helper() in security/commoncap.c over the namespaces that
// nscap.c built, for a request that needs CAP_SYS_ADMIN over one of them.
export type Ns = "host" | "yours" | "inner" | "theirs";
export interface Namespace { name: string; parent: Ns | null; owner: number; depth: number; by: string; recorded: string }

export const NAMESPACES: Record<Ns, Namespace> = {
  host: { name: "the host", parent: null, owner: 0, depth: 0, by: "", recorded: "init" },
  yours: { name: "A", parent: "host", owner: 1000, depth: 1, by: "made by uid 1000", recorded: "U1" },
  inner: { name: "B", parent: "yours", owner: 1000, depth: 2, by: "made by A’s root", recorded: "U2" },
  theirs: { name: "a container", parent: "host", owner: 0, depth: 1, by: "made by the host’s root", recorded: "W" },
};

/** uid is the number the host knows the caller by. */
export interface Caller { key: string; label: string; ns: Ns; uid: number; cap: boolean; recorded: string }

export const CALLERS: Caller[] = [
  { key: "root", label: "root", ns: "host", uid: 0, cap: true, recorded: "root in init" },
  { key: "less", label: "root without CAP_SYS_ADMIN", ns: "host", uid: 0, cap: false, recorded: "root in init without CAP_SYS_ADMIN" },
  { key: "you", label: "uid 1000", ns: "host", uid: 1000, cap: false, recorded: "UID 1000 in init" },
  { key: "other", label: "uid 1001", ns: "host", uid: 1001, cap: false, recorded: "UID 1001 in init" },
  { key: "yourroot", label: "root", ns: "yours", uid: 1000, cap: true, recorded: "root in U1" },
  { key: "innerroot", label: "root", ns: "inner", uid: 1000, cap: true, recorded: "root in U2" },
  { key: "theirroot", label: "root", ns: "theirs", uid: 100000, cap: true, recorded: "root in W" },
];

export interface Answer { yes: boolean; why: string; path: Ns[] }

export function ask(caller: Caller, target: Ns): Answer {
  const path: Ns[] = [];
  let at = target;
  for (;;) {
    const ns = NAMESPACES[at];
    path.push(at);
    const out = path.length > 1;
    if (at === caller.ns) return { yes: caller.cap, why: `${out ? "the walk goes out to the host, " : ""}the caller’s own namespace, where it ${caller.cap ? "has" : "lacks"} the capability`, path };
    if (ns.depth <= NAMESPACES[caller.ns].depth) return { yes: false, why: "it isn’t inside the caller’s own namespace", path };
    if (ns.parent === caller.ns && ns.owner === caller.uid) return { yes: true, why: out ? "the walk goes out one step, to a namespace that the caller made" : "the caller made it", path };
    at = ns.parent!;
  }
}

export const caller = (key: string): Caller => CALLERS.find((c) => c.key === key) ?? CALLERS[2];
