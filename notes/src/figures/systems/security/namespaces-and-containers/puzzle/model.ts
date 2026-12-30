// What uid 1000 could do after `unshare` with each set of letters, as recorded.
import recorded from "../../../../../../content/systems/security/namespaces-and-containers-experiments/commands.json" with { type: "json" };

export const LETTERS = ["m", "n", "u", "i", "p"] as const;
export type Letter = (typeof LETTERS)[number];

export const THINGS: Record<Letter, string> = { m: "mount tree", n: "network", u: "host name", i: "IPC objects", p: "process IDs" };

/** The part of commands.txt that the figure shows, in its order. */
export const SHOWN = [
  "hostname box",
  "echo box > /proc/sys/kernel/hostname",
  "mount -t tmpfs none /mnt",
  "mount -t proc proc /mnt",
  "mount -t ext4 ./disk /mnt",
  "nft add table inet t",
  "echo 1 > /proc/sys/net/ipv4/ip_forward",
  "python3 -m http.server 80 -b 0.0.0.0",
  "echo 1000000 > /proc/sys/kernel/shmmax",
  "chown 0 mine",
  "cat /etc/shadow",
  "date -s now",
];

export interface State { user: boolean; letters: string }
export interface Row { command: string; ok: boolean; why: string }

type Run = string | [number, string][];
const runs = recorded.runs as unknown as Record<string, Run>;

/** Puts the letters in the order the recording names them. */
export const sorted = (letters: string): string => LETTERS.filter((l) => letters.includes(l)).join("");

export const parse = (text: string): State => ({ user: text.includes("U"), letters: sorted(text.replace("Ur", "")) });

/** The command line that makes this set. A new PID namespace holds only children, hence --fork. */
export function line({ user, letters }: State): string {
  if (!user && !letters) return "";
  return `unshare -${user ? "Ur" : ""}${letters}${letters.includes("p") ? " --fork" : ""}`;
}

const short = (why: string): string => why.replace(/^.*: /, "").replace(/^\[Errno \d+\] /, "").replace(/\.$/, "");

export function look(s: State): { refused: string; rows: Row[] } {
  const run = runs[`-${s.user ? "Ur" : ""}${s.letters}`];
  if (typeof run === "string") return { refused: short(run), rows: SHOWN.map((command) => ({ command, ok: false, why: "" })) };
  return {
    refused: "",
    rows: SHOWN.map((command) => {
      const [status, why] = run[recorded.commands.indexOf(command)];
      return { command, ok: status === 0, why: short(why) };
    }),
  };
}
