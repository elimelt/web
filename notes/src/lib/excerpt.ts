// The files that scripts/excerpts.py writes: another project's code, with
// marks where a part is folded or left out.

export interface Part {
  kind: "fold" | "cut" | "gap";
  label: string;
  /** Lines in the project's file. */
  from: number;
  to: number;
  /** The part's place among the lines of `code`. A cut or a gap stands before line `at`. */
  at: number;
  size: number;
}

export interface Excerpt {
  code: string;
  parts: Part[];
  path: string;
  license: string;
  places: { from: number; to: number; url: string }[];
  /** What was left out without a mark, such as comments. */
  dropped: string[];
}

export function excerpt(text: string): Excerpt {
  const lines = text.replace(/\n$/, "").split("\n");
  const head = /^\/\/@ from (\S+) (\S+) (\S+) (\S+)$/.exec(lines[0]);
  if (!head) throw new Error("an excerpt starts with its source: run scripts/excerpts.py write");
  const [, repo, tag, path, license] = head;
  const url = (a: number, b: number) => `https://github.com/${repo}/blob/${tag}/${path}#L${a}-L${b}`;
  const code: string[] = [];
  const parts: Part[] = [];
  const places: Excerpt["places"] = [];
  const dropped = new Set<string>();
  let open: Part | undefined;
  for (const line of lines.slice(1)) {
    const mark = /^\/\/@ (lines|fold|cut|drop|end)(?: (\d+)-(\d+)(?: (.*))?)?$/.exec(line);
    if (!mark) {
      code.push(line);
      if (open) open.size++;
      continue;
    }
    const [, kind, a, b, label = ""] = mark;
    if (kind === "end") {
      open = undefined;
      continue;
    }
    if (kind === "drop") {
      dropped.add(label);
      continue;
    }
    const [from, to] = [Number(a), Number(b)];
    if (kind === "lines") {
      if (places.length) parts.push({ kind: "gap", label: "", from, to, at: code.length, size: 0 });
      places.push({ from, to, url: url(from, to) });
      continue;
    }
    const part: Part = { kind: kind as "fold" | "cut", label, from, to, at: code.length, size: 0 };
    parts.push(part);
    if (kind === "fold") open = part;
  }
  return { code: code.join("\n"), parts, path, license: license.replace("PostgreSQL", "PostgreSQL License").split("/").join(" or ").replace("public-domain", "Public domain"), places, dropped: [...dropped] };
}

type El = { type: string; tagName?: string; properties?: Record<string, unknown>; children?: El[]; value?: string };
const el = (tagName: string, properties: Record<string, unknown>, children: El[]): El => ({ type: "element", tagName, properties, children });
const words = (value: string): El => ({ type: "text", value });

/** "12 lines", for a label. */
const count = (p: Part): string => `${p.to - p.from + 1} line${p.to === p.from ? "" : "s"}`;

const text = (node: El): string => node.value ?? (node.children ?? []).map(text).join("");

/** How deep a line starts, with the width of a tab left to the page. */
const depth = (line: string): string => {
  const [, tabs, spaces] = /^(\t*)( *)/.exec(line)!;
  return tabs || spaces ? `--in:calc(${tabs.length} * var(--tab) + ${spaces.length}ch)` : "";
};

/** Code that is aligned far to the right would leave a phone no room beside its indent. This puts such an indent in a span that the page can narrow. */
const narrowed = (line: El): boolean => {
  const [indent, tabs, spaces] = /^(\t*)( *)/.exec(text(line))!;
  if (tabs.length * 2 + spaces.length <= 16) return false;
  let first = line;
  while (first.children?.[0] && first.children[0].type === "element") first = first.children[0];
  const word = first.children?.[0];
  if (!word?.value?.startsWith(indent)) return false;
  first.children!.splice(0, 1, el("span", { class: "indent" }, [words(indent)]), words(word.value.slice(indent.length)));
  return true;
};

/** Puts the folded lines of highlighted code into <details>, where the marks were. */
export function folds(e: Excerpt) {
  const place = (n: number) => e.places.find((p) => n >= p.from && n <= p.to)!;
  return {
    name: "excerpt-folds",
    code(node: El) {
      const lines = node.children!.filter((c) => c.type === "element");
      for (const line of lines) {
        const style = depth(text(line));
        if (style) line.properties = { ...line.properties, style };
        if (narrowed(line)) line.properties = { ...line.properties, "data-deep": "" };
      }
      const indent = (i: number) => (lines[i]?.properties?.style as string | undefined) ?? "";
      const out: El[] = [];
      const put = (line: El, last: boolean) => out.push(line, ...(last ? [] : [words("\n")]));
      let i = 0;
      const until = (end: number, before: boolean) => {
        for (; i < end; i++) put(lines[i], i === lines.length - 1 || (before && i === end - 1));
      };
      for (const p of e.parts) {
        until(p.at, true);
        if (p.kind === "gap") out.push(el("span", { class: "gap", ariaHidden: "true" }, []));
        else if (p.kind === "cut") {
          // It stands as deep as the line before it, or the one after.
          const deep = indent(p.at) || indent(p.at - 1);
          const url = place(p.from).url.replace(/#.*/, `#L${p.from}-L${p.to}`);
          out.push(el("span", { class: "cut", style: deep }, [el("span", {}, [words(`${p.label} (`), el("a", { href: url }, [words(count(p))]), words(")")])]));
        } else {
          const inside: El[] = [];
          for (; i < p.at + p.size; i++) inside.push(lines[i], ...(i === p.at + p.size - 1 ? [] : [words("\n")]));
          out.push(el("details", {}, [el("summary", { style: indent(p.at) }, [el("span", {}, [words(`${p.label} (${count(p)})`)])]), el("div", {}, inside)]));
        }
      }
      until(lines.length, false);
      node.children = out;
    },
  };
}
