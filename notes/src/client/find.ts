// Finds notes by what they are called: title, address, tags, description. The
// list is small, so an answer is there before the next key.
export interface Known { url: string; title: string; where: string; about: string; other: string; light: string; dark: string }

let known: Promise<Known[]> | undefined;
export const notes = (): Promise<Known[]> =>
  (known ??= fetch("/static/find.json")
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((rows: string[][]) => rows.map(([url, title, where, about, other, light, dark]) => ({ url, title, where, about, other, light, dark })))
    .catch((error) => {
      known = undefined;
      throw error;
    }));

export const words = (s: string): string[] => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").match(/[\p{L}\p{N}]+/gu) ?? [];
/** Forms of one word meet in a common beginning: caches, cached and caching. */
const stem = (w: string): string => (w.length > 4 ? w.replace(/(?:ing|ed|es|s|e)$/, "") : w);

/** How well a word is met by a list of them: whole, in another form, or as its beginning. */
function meets(word: string, list: string[]): number {
  let best = 0;
  for (const w of list) {
    if (w === word) return 1;
    if (stem(w) === stem(word)) best = Math.max(best, 0.85);
    else if (w.startsWith(word)) best = Math.max(best, 0.5 + (0.3 * word.length) / w.length);
  }
  return best;
}

/** Notes that hold every word asked for, the best first. With `some`, those that hold any. */
export function match(query: string, list: Known[], some = false): Known[] {
  const asked = words(query);
  if (!asked.length) return [];
  const phrase = asked.join(" ");
  const found = list
    .map((n) => {
      const title = words(n.title), other = words(n.other), where = words(n.where), about = words(n.about);
      let score = 0;
      for (const w of asked) {
        const s = Math.max(10 * meets(w, title), 7 * meets(w, other), 3 * meets(w, where), 1.6 * meets(w, about));
        if (!s && !some) return { n, score: 0 };
        score += s;
      }
      // All that was asked, in its order, and little else in the title.
      const whole = title.join(" ");
      if (whole.startsWith(phrase)) score += 6 * asked.length;
      else if (whole.includes(phrase) || n.other.includes(phrase)) score += 3 * asked.length;
      score += (3 * asked.length) / Math.max(asked.length, title.length);
      return { n, score };
    })
    .filter((f) => f.score > 0)
    .sort((a, b) => b.score - a.score);
  // Among notes that hold only some of the words, those far behind the best are chance.
  return found.filter((f) => !some || f.score > found[0].score * 0.45).map((f) => f.n);
}
