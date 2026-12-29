// The drawing: holders along the top, objects hanging below them, one string
// for every reference. Positions are percentages across, so the text keeps its
// size on a phone.

import { KINDS, can, facts, start, type Action, type Kind, type State } from "./model.ts";

const NAME: Record<Kind, string> = { link: "link", prog: "program", map: "map" };
/** Any numbers would do: the kernel counts up. */
const ID: Record<Kind, number> = { link: 12, prog: 96, map: 41 };
const FD: Record<Kind, number> = { map: 3, prog: 4, link: 5 };

/** Command lines a person would type for each action. */
export function command(before: State, a: Action | null): string {
  if (a === null || a === "with link") return "# python3 counter.py prog";
  if (a === "with netlink") return "# a loader that attaches over netlink";
  if (a === "end") return "(the loader ends)";
  if (a === "detach") return before.how === "link" ? `# bpftool link detach id ${ID.link}` : "# ip link set lo xdpgeneric off";
  if (before.pins.includes(a)) return `# rm /sys/fs/bpf/${a}`;
  return `# bpftool ${a} pin id ${ID[a]} /sys/fs/bpf/${a}`;
}

/** What holds the program up, or why it fell, in this state. */
export function why(s: State): string {
  const { held, runs } = facts(s);
  const files = s.pins.map((k) => `/sys/fs/bpf/${k}`);
  if (!held.map) return "Nothing refers to any of them, so the kernel has freed them all.";
  if (!held.prog) return "Only the map has a name. Its last count can still be read, and nothing adds to it.";
  if (runs && s.how === "netlink") return s.loader ? "lo refers to the program itself. The loader isn't needed." : "lo refers to the program itself. No process or file has to.";
  if (runs && s.loader) return s.pins.includes("link") ? "The link has two strings, the loader's and the file's. Either is enough." : "The link hangs from the loader alone, and lo calls the program only while the link exists.";
  if (runs) return "The file holds the link, the link holds the program, and the program holds the map.";
  const by = s.loader ? "the loader" : files.filter((f) => !f.endsWith("map")).join(" and ");
  if (s.off) return `Nothing calls the program any more. It stays loaded because of ${by}.`;
  return `The link hung from the loader alone. It went, and lo stopped calling. The program stays loaded because of ${by}.`;
}

/** Once the page is live a button that does nothing now stays focusable. */
const button = (s: State, a: Action, cls: string, label: string, inner: string, live: boolean): string =>
  `<button type="button" class="${cls}" data-act="${a}" aria-label="${label}" ${live ? `aria-disabled="${!can(s, a)}"` : "disabled"}>${inner}</button>`;

export function drawing(s: State, live: boolean): string {
  const { held, runs } = facts(s);
  const link = s.how === "link";
  const kinds = link ? KINDS : KINDS.slice(1);
  const string = (cls: string, on: boolean, tag = "") => `<i class="eh-string ${cls}${on ? "" : " eh-cut"}">${tag}</i>`;
  const loader = button(s, "end", `eh-loader${s.loader ? "" : " eh-gone"}`, s.loader ? "End the loader" : "The loader has ended", `loader<small>${s.loader ? "end it" : "ended"}</small>`, live);
  const lo = button(s, "detach", "eh-lo", runs ? "Detach the program from lo" : "lo calls nothing", `lo<small>${runs ? "detach" : "idle"}</small>`, live);
  const pins = kinds.map((k) => {
    const on = s.pins.includes(k);
    return button(s, k, `eh-pin eh-at-${k}${on ? "" : " eh-gone"}`, `${on ? "Remove" : "Make"} the file /sys/fs/bpf/${k}`, `${k}<small>${on ? "rm" : held[k] ? "pin" : "&nbsp;"}</small>`, live);
  });
  return `${loader}${lo}<span class="eh-dir">/sys/fs/bpf</span>${pins.join("")}
${string("eh-calls", runs)}${link ? string("eh-link-prog", held.link) : string("eh-lo-prog", !s.off)}${string("eh-prog-map", held.prog)}
${kinds.map((k) => string(`eh-fd eh-fd-${k}`, s.loader, `<b>${FD[k]}</b>`) + string(`eh-file eh-at-${k} eh-file-${k}`, s.pins.includes(k))).join("")}
${kinds.map((k) => `<div class="eh-ghost eh-${k}">${NAME[k]} freed</div><div class="eh-box eh-${k}${held[k] ? "" : " eh-fell"}">${NAME[k]}</div>`).join("")}`;
}

export function readout(s: State, line: string): string {
  const { held, runs } = facts(s);
  return `<code class="eh-command">${line}</code>
<dl><dt>Program</dt><dd>${held.prog ? "loaded" : "freed"}</dd><dt>Next 20 packets</dt><dd class="${runs ? "eh-on" : "eh-off"}">${runs ? "20" : "0"} counted</dd></dl>
<p>${why(s)}</p>`;
}

export function render(): string {
  const s = start("link");
  const mode = (a: Action, label: string, on: boolean) => `<button type="button" data-act="${a}" aria-pressed="${on}" disabled>${label}</button>`;
  return `<div class="eh-draw" data-part="draw">${drawing(s, false)}</div>
<div class="eh-side"><div class="eh-read" data-part="read" aria-live="polite">${readout(s, command(s, null))}</div>
<div class="eh-modes" role="group" aria-label="Start again">Start again, attached ${mode("with link", "with a link", true)} ${mode("with netlink", "over netlink", false)}</div>
<p class="eh-key"><span><i class="eh-k-hold"></i>keeps in existence</span> <span><i class="eh-k-call"></i>calls on each packet</span></p></div>`;
}
