// Every note on notes.elimelt.com, by subject and section, read from notes/content
// when the site is built. Colours follow the notes site's own rule (notes/src/site/site.ts).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const CONTENT = join(process.cwd(), 'notes/content');
const ORIGIN = 'https://notes.elimelt.com';

/** The subjects in the order the notes list them, each with its stretch of the colour circle. */
const SUBJECTS: [folder: string, name: string, arc: [number, number]][] = [
  ['systems', 'Systems', [205, 300]],
  ['ml', 'Machine learning', [18, 62]],
  ['algorithms', 'Algorithms', [135, 172]],
  ['math', 'Mathematics', [325, 350]],
  ['hardware', 'Hardware', [72, 100]],
  ['software', 'Software engineering', [112, 122]],
];
const NAMES: Record<string, string> = {
  nlp: 'Natural language processing',
  'gpu-programming': 'GPU programming',
  foundations: 'Algorithm foundations',
  practice: 'Problem patterns',
  probabilistic: 'Filters and sketches',
};

export interface Section { name: string; url: string; count: number; light: string; dark: string }
export interface Subject { name: string; url: string; sections: Section[] }

const published = (file: string): boolean => {
  const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(file, 'utf8'))?.[1];
  return front !== undefined && !/^(?:hidden|archive|draft):\s*true\b/m.test(front);
};

/** Notes in a folder and everything under it; a folder's index page is not one. */
function count(dir: string, deep = true): number {
  if (existsSync(join(dir, '.hidden'))) return 0;
  return readdirSync(dir, { withFileTypes: true }).reduce((sum, entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sum + (deep ? count(path) : 0);
    return sum + (/^(?!index\.).+\.mdx?$/.test(entry.name) && published(path) ? 1 : 0);
  }, 0);
}

const words = (folder: string): string => NAMES[folder] ?? folder.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
const colours = (h: number) => ({ light: `oklch(0.55 0.13 ${h.toFixed(1)})`, dark: `oklch(0.74 0.115 ${h.toFixed(1)})` });

export function subjects(): Subject[] {
  return SUBJECTS.map(([folder, name, [from, to]]) => {
    const dir = join(CONTENT, folder);
    const url = `${ORIGIN}/${folder}/`;
    const folders = readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => ({ entry: entry.name, count: count(join(dir, entry.name)) }))
      .filter((section) => section.count > 0)
      .sort((a, b) => (a.entry < b.entry ? -1 : 1));
    const sections: Section[] = folders.map((section, i) => ({
      name: words(section.entry),
      url: `${url}${section.entry}/`,
      count: section.count,
      ...colours(from + (to - from) * (folders.length < 2 ? 0.5 : i / (folders.length - 1))),
    }));
    // Notes that stand in the subject itself.
    const own = count(dir, false);
    if (own) sections.push({ name, url, count: own, ...colours((from + to) / 2) });
    return { name, url, sections };
  });
}
