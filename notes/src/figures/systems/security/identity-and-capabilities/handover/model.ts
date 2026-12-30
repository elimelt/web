// What execve does to a process's capabilities (security/commoncap.c, cap_bprm_creds_from_file), and the
// little family of processes that one server's capability is passed down.
export interface Proc { ruid: number; euid: number; inh: bigint; perm: bigint; eff: bigint; bset: bigint; amb: bigint; nnp: boolean; noroot?: boolean }
/** An executable: its set-user-ID owner, if that bit is set, and its file capabilities. */
export interface File { suid: number | null; fP: bigint; fI: bigint; fE: boolean }
/** Who granted the capability: root's own rule, the file, the file and its caller, the caller, or nobody. */
export type Voucher = "root" | "file" | "both" | "caller" | "none";

/** The process after execve, or null where execve fails with EPERM. */
export function execve(p: Proc, f: File): (Proc & { by: Voucher }) | null {
  const fcaps = (f.fP | f.fI) !== 0n || f.fE;
  let euid = f.suid !== null && !p.nnp ? f.suid : p.euid;
  const fromFile = p.bset & f.fP, fromBoth = p.inh & f.fI;
  let perm = fromFile | fromBoth;
  if (f.fE && (f.fP & ~perm) !== 0n) return null;
  let effective = f.fE, root = false;
  if (!p.noroot && !(fcaps && euid === 0 && p.ruid !== 0)) {
    root = euid === 0 || p.ruid === 0;
    if (root) perm = p.bset | p.inh;
    if (euid === 0) effective = true;
  }
  const changed = euid !== p.euid;
  if (p.nnp && (changed || (perm & ~p.perm) !== 0n)) {
    euid = p.ruid;
    perm &= p.perm;
  }
  const amb = fcaps || changed ? 0n : p.amb;
  const by: Voucher = perm === 0n && amb === 0n ? "none" : root ? "root" : amb ? "caller" : (perm & fromFile) !== 0n ? "file" : "both";
  perm |= amb;
  return { ...p, euid, perm, eff: effective ? perm : amb, amb, by };
}

export const PORT80 = 1n << 10n;
/** The bounding set of the machine that recorded trees.json: all 41 but number 24, CAP_SYS_RESOURCE. */
export const ALL = 0x1fffeffffffn;

export const LAUNCHERS = { root: "stays root", holds: "keeps only the right to port 80", inherit: "keeps it, marked inheritable", ambient: "keeps it, raised to ambient" };
export const FILES = { plain: "no mark", ep: "=ep", ei: "=ei", suid: "set-user-ID root" };
export type Launcher = keyof typeof LAUNCHERS;
export type Mark = keyof typeof FILES;
export interface State { launcher: Launcher; file: Mark; nnp: boolean }

const none = { suid: null, fP: 0n, fI: 0n, fE: false };
const MARKS: Record<Mark, File> = { plain: none, ep: { ...none, fP: PORT80, fE: true }, ei: { ...none, fI: PORT80, fE: true }, suid: { ...none, suid: 0 } };

export function starter(who: Launcher | "nothing" | "noor", nnp: boolean, bset = ALL): Proc {
  if (who === "root") return { ruid: 0, euid: 0, inh: 0n, perm: bset, eff: bset, bset, amb: 0n, nnp };
  const uid = who === "noor" ? 1001 : 1000;
  const perm = who === "noor" || who === "nothing" ? 0n : PORT80;
  return { ruid: uid, euid: uid, perm, eff: perm, inh: who === "inherit" || who === "ambient" ? PORT80 : 0n, amb: who === "ambient" ? PORT80 : 0n, bset, nnp };
}

/** The server, its helper (an ordinary program) and the set-user-ID root tool that the helper runs. */
export function chain(from: Proc, file: Mark): (Proc & { by: Voucher })[] {
  const server = execve(from, MARKS[file])!;
  const helper = execve(server, MARKS.plain)!;
  return [server, helper, execve(helper, MARKS.suid)!];
}

export interface Row { name: string; depth: number; mask: bigint; why: string }

export function family(s: State): Row[] {
  const from = starter(s.launcher, s.nnp);
  const [server, helper, tool] = chain(from, s.file);
  const noor = starter("noor", false);
  const [hers] = chain(noor, s.file);
  const ignored = s.nnp && s.launcher !== "root" ? "set-user-ID bit ignored" : "";
  const also = (text: string, more: string) => (text ? `${text}, ${more}` : more);

  const forServer = (): string => {
    if (s.launcher === "root") return "started by root";
    if (s.file === "suid" && !s.nnp) return "root owns the file";
    const note = s.file === "suid" ? ignored : "";
    if (server.by === "file") return s.nnp ? "from the file, and the launcher had it" : "from the file";
    if (server.by === "both") return "inheritable, and the file has =ei";
    if (server.by === "caller") return also(note, "ambient, from the launcher");
    if (s.file === "ei") return "=ei, but not inheritable in the launcher";
    return also(note, s.launcher === "inherit" ? "inheritable, but the file has no =ei" : "not granted");
  };
  const forTool = (): string => (s.launcher === "root" ? "started by root" : !s.nnp ? "root owns the file" : also(ignored, tool.by === "caller" ? "ambient, from the helper" : "not granted"));
  return [
    { name: "launcher", depth: 0, mask: from.perm, why: s.launcher === "root" ? "is root" : "was root, now user 1000" },
    { name: "server", depth: 1, mask: server.perm, why: forServer() },
    { name: "helper", depth: 2, mask: helper.perm, why: helper.by === "root" ? "started by root" : helper.by === "caller" ? "ambient, from the server" : "not granted" },
    { name: "set-user-ID tool", depth: 3, mask: tool.perm, why: forTool() },
    { name: "other user’s shell", depth: 0, mask: 0n, why: "user 1001" },
    { name: "server", depth: 1, mask: hers.perm, why: { file: "from the file", root: "root owns the file", none: s.file === "ei" ? "=ei, but not inheritable in the shell" : "not granted", both: "", caller: "" }[hers.by] },
  ];
}

export const count = (mask: bigint): number => mask.toString(2).replaceAll("0", "").length;

/** Who can bind port 80, in a sentence. */
export function verdict(s: State): string {
  const rows = family(s);
  const can = (i: number) => (rows[i].mask & PORT80) !== 0n;
  const others = [can(2) && "its helper", can(3) && "the tool", can(5) && "the other user"].filter((x): x is string => !!x);
  const list = others.length > 2 ? `${others[0]}, ${others[1]} and ${others[2]}` : others.join(" and ");
  if (!can(1)) return `The server can’t bind port 80.${list ? ` ${list[0].toUpperCase()}${list.slice(1)} can.` : ""}`;
  return list ? `The server can bind port 80. So can ${list}.` : "The server can bind port 80. Its helper, the tool and the other user can’t.";
}

export const key = (s: State): string => `${s.launcher}/${s.file}/${s.nnp ? 1 : 0}`;
export function parse(text: string): State | null {
  const [launcher, file, nnp] = text.split("/");
  return Object.hasOwn(LAUNCHERS, launcher) && Object.hasOwn(FILES, file ?? "") ? { launcher: launcher as Launcher, file: file as Mark, nnp: nnp === "1" } : null;
}
