// Where changes wait: this browser's own storage, one entry for each note.
import type { Item, Page } from "./changes.ts";

const KEY = "edit:";
/** "on" while editing, "ready" when the pencil is there but the page is only read. */
export type Mode = "on" | "ready" | null;
export const mode = (): Mode => localStorage.getItem("edit") as Mode;
export const setMode = (m: Mode): void => (m ? localStorage.setItem("edit", m) : localStorage.removeItem("edit"));

export function pages(): Page[] {
  const out: Page[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)!;
    if (!key.startsWith(KEY)) continue;
    try {
      const page = JSON.parse(localStorage.getItem(key)!) as Page;
      if (page.items?.length) out.push(page);
    } catch {
      // Not ours, or cut short: left where it is.
    }
  }
  return out.sort((a, b) => Math.min(...a.items.map((i) => i.made)) - Math.min(...b.items.map((i) => i.made)));
}
export const load = (path: string): Page | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY + path) ?? "null");
  } catch {
    return null;
  }
};
/** False when the browser has no room or refuses: the reader has to know. */
export function save(page: Page): boolean {
  try {
    if (page.items.length) localStorage.setItem(KEY + page.path, JSON.stringify(page));
    else localStorage.removeItem(KEY + page.path);
    return true;
  } catch {
    return false;
  }
}
export const clear = (): void => pages().forEach((p) => localStorage.removeItem(KEY + p.path));
export const drop = (path: string, item: Item["id"]): void => {
  const page = load(path);
  if (page) save({ ...page, items: page.items.filter((i) => i.id !== item) });
};
export const isOurs = (key: string | null): boolean => key === null || key === "edit" || key.startsWith(KEY);
