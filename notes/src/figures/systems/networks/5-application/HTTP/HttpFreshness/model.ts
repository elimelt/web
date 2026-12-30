// One browser's stored copy over one made-up day, by the rules of RFC 9111
// for a private cache. The page last changed ten days before the day starts
// and changes once more during it. Times are minutes after midnight.

export const OPEN = 8 * 60;
export const CLOSE = 20 * 60;
export const LAST_CHANGE = OPEN - 10 * 24 * 60;
/** When the page is looked at. Made up. */
export const VIEWS = [480, 505, 545, 575, 632, 680, 706, 735, 762, 800, 850, 905, 990, 1080, 1170];

export interface Policy {
  stored: boolean; // may the copy be kept?
  life: number; // minutes it may be shown without asking
  guessed: boolean; // no lifetime was given, so the browser made one up
}

/** What a browser makes of a Cache-Control value on a page last changed `age` minutes before it was sent. */
export function policy(field: string, age: number): Policy {
  const said = new Map<string, string>();
  for (const part of field.toLowerCase().split(",")) {
    const [name, value = ""] = part.split("=").map((x) => x.trim());
    if (name && !said.has(name)) said.set(name, value.replace(/^"(.*)"$/, "$1"));
  }
  if (said.has("no-store")) return { stored: false, life: 0, guessed: false };
  if (said.has("no-cache")) return { stored: true, life: 0, guessed: false };
  const seconds = said.get("max-age");
  if (seconds !== undefined) return { stored: true, life: /^\d+$/.test(seconds) ? Number(seconds) / 60 : 0, guessed: false };
  return { stored: true, life: Math.max(0, age) * 0.1, guessed: true };
}

export type How = "sent" | "checked" | "copy";
export interface View {
  at: number;
  how: How;
  version: number; // the one shown
  old: boolean; // the server already had a newer one
}
export interface Day {
  policy: Policy;
  views: View[];
  /** Stretches in which the copy is shown without asking. */
  fresh: [from: number, to: number][];
  worst: number; // the longest after the change that the old page was still shown, minutes
  open: boolean; // the day's last view still showed the old page
}

export function day(field: string, change: number): Day {
  let copy: { version: number; until: number } | null = null;
  const views: View[] = [];
  const fresh: [number, number][] = [];
  let first: Policy | null = null;
  let worst = 0;
  for (const at of VIEWS) {
    const version = at >= change ? 2 : 1;
    let how: How;
    if (copy && at < copy.until) how = "copy";
    else {
      const p = policy(field, at - (version === 2 ? change : LAST_CHANGE));
      first ??= p;
      how = copy?.version === version ? "checked" : "sent";
      copy = p.stored ? { version, until: at + p.life } : null;
      if (p.stored && p.life > 0) fresh.push([at, Math.min(CLOSE, at + p.life)]);
    }
    const shown = how === "copy" ? copy!.version : version;
    views.push({ at, how, version: shown, old: shown < version });
    if (shown < version) worst = at - change;
  }
  return { policy: first!, views, fresh, worst, open: views.at(-1)!.old };
}
