// Reads the two recordings the figures draw out of record.txt.

export interface Look { name: string; pid: number; ppid: number; state: string; exe: string; cwd: string; files: number; maps: number; rssKb: number; exit: number }
export interface Map { pid: number; stack: string; library: string; heap: string; data: string; handler: string }

const section = (text: string, name: string): string => {
  const at = text.indexOf(`== ${name}`);
  if (at < 0) throw new Error(`no section ${name}`);
  return text.slice(at, text.indexOf("\n==", at));
};

const field = (block: string, key: string): string | undefined =>
  block.match(new RegExp(`^${key}:?\\s+(.*)$`, "m"))?.[1];

function look(block: string): Look {
  const get = (key: string): string => field(block, key) ?? "";
  return {
    name: get("Name"), pid: Number(get("Pid")), ppid: Number(get("PPid")), state: get("State")[0],
    exe: get("exe"), cwd: get("cwd"), files: Number(get("files")), maps: Number(get("maps")),
    rssKb: parseInt(get("VmRSS") || "0", 10), exit: Number(get("exit")),
  };
}

export function lifeAndDeath(text: string): { alive: Look; exited: Look } {
  const [, alive, exited] = section(text, "zombie").split(/^-- /m);
  return { alive: look(alive), exited: look(exited) };
}

export function twoMaps(text: string): { before: Map; after: Map } {
  const [, before, after] = section(text, "where").split(/^(?=pid )/m);
  const map = (block: string): Map => {
    const get = (key: string): string => field(block, key)!;
    return { pid: Number(get("pid")), stack: get("stack"), library: get("library"), heap: get("heap"), data: get("data"), handler: get("handler") };
  };
  return { before: map(before), after: map(after) };
}
