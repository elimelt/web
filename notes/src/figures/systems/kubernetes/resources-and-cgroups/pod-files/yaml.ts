// Reads the part of YAML that people write pod specs in: block maps and lists,
// {flow: maps}, [flow, lists], quoted and plain scalars, comments. Every pair
// keeps its place in the text, so the figure can point at it and delete it.

export interface Pair {
  key: string;
  value: Node;
  /** Where the pair stands in the text, key to end of value. */
  start: number;
  end: number;
}
export type Node =
  | { kind: "map"; pairs: Pair[] }
  | { kind: "list"; items: Node[] }
  | { kind: "scalar"; text: string }
  | { kind: "null" };

export class YamlError extends Error {}

interface Line {
  no: number;
  indent: number;
  text: string;
  at: number;
}

const fail = (no: number, what: string): never => {
  throw new YamlError(`line ${no}: ${what}`);
};

/** The line without its comment and trailing space. */
function bare(s: string): string {
  let quote = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "#" && (i === 0 || /\s/.test(s[i - 1]))) return s.slice(0, i).trimEnd();
  }
  return s.trimEnd();
}

function split(text: string): Line[] {
  const out: Line[] = [];
  let at = 0;
  text.split("\n").forEach((raw, i) => {
    const s = bare(raw);
    const indent = s.length - s.trimStart().length;
    if (/^\s*\t/.test(s)) fail(i + 1, "YAML indents with spaces, not tabs");
    if (s.trim() && s.trim() !== "---") out.push({ no: i + 1, indent, text: s.slice(indent), at: at + indent });
    at += raw.length + 1;
  });
  return out;
}

const KEY = /^("[^"]*"|'[^']*'|[^\s"'{}[\],:#&*!|>%@`-][^:{}[\],]*?|-[^\s:][^:]*?)\s*:(?=\s|$)/;
const unquote = (s: string): string => (/^(".*"|'.*')$/s.test(s) ? s.slice(1, -1) : s);
const isItem = (l: Line): boolean => l.text === "-" || l.text.startsWith("- ");

/** A {map}, [list] or scalar on one line; returns the node and where it ended. */
function flow(s: string, i: number, base: number, no: number): [Node, number] {
  const skip = (): void => {
    while (s[i] === " ") i++;
  };
  skip();
  const open = s[i];
  if (open === "{" || open === "[") {
    const close = open === "{" ? "}" : "]";
    const pairs: Pair[] = [];
    const items: Node[] = [];
    i++;
    for (;;) {
      skip();
      if (i >= s.length) fail(no, `no ${close} on this line`);
      if (s[i] === close) break;
      if (open === "{") {
        const m = KEY.exec(s.slice(i)) ?? fail(no, "expected “key: value” inside { }");
        const start = i;
        const [value, end] = flow(s, i + m[0].length, base, no);
        add(pairs, { key: unquote(m[1]), value, start: base + start, end: base + end }, no);
        i = end;
      } else {
        const [value, end] = flow(s, i, base, no);
        items.push(value);
        i = end;
      }
      skip();
      if (s[i] === ",") i++;
      else if (s[i] !== close) fail(no, `expected a comma or ${close}`);
    }
    return [open === "{" ? { kind: "map", pairs } : { kind: "list", items }, i + 1];
  }
  const m = /^("[^"]*"|'[^']*'|[^,{}[\]]*)/.exec(s.slice(i))!;
  const text = m[0].trimEnd();
  if (!text && open !== undefined && open !== "," && open !== "}" && open !== "]") fail(no, `did not expect ${open}`);
  return [text ? { kind: "scalar", text: unquote(text) } : { kind: "null" }, i + text.length];
}

function add(pairs: Pair[], p: Pair, no: number): void {
  if (pairs.some((q) => q.key === p.key)) fail(no, `${p.key} is there twice`);
  pairs.push(p);
}

export function parse(text: string): Node {
  const lines = split(text);
  let i = 0;

  function block(indent: number): Node {
    if (isItem(lines[i])) {
      const items: Node[] = [];
      while (i < lines.length && lines[i].indent === indent && isItem(lines[i])) {
        const l = lines[i];
        const rest = l.text.slice(1);
        const pad = rest.length - rest.trimStart().length + 1;
        if (!rest.trim()) {
          i++;
          items.push(i < lines.length && lines[i].indent > indent ? block(lines[i].indent) : { kind: "null" });
        } else {
          lines[i] = { no: l.no, indent: indent + pad, text: l.text.slice(pad), at: l.at + pad };
          items.push(KEY.test(lines[i].text) || isItem(lines[i]) ? block(indent + pad) : inline(lines[i++], 0));
        }
      }
      return { kind: "list", items };
    }
    const pairs: Pair[] = [];
    while (i < lines.length && lines[i].indent === indent && !isItem(lines[i])) {
      const l = lines[i++];
      const m = KEY.exec(l.text) ?? fail(l.no, "expected “key: value”");
      let value: Node;
      let end = l.at + l.text.length;
      if (m[0].length === l.text.length) {
        const next = lines[i];
        value = next && (next.indent > indent || (next.indent === indent && isItem(next))) ? block(next.indent) : { kind: "null" };
        const last = lines[i - 1];
        end = last.at + last.text.length;
      } else value = inline(l, m[0].length);
      add(pairs, { key: unquote(m[1]), value, start: l.at, end }, l.no);
    }
    if (i < lines.length && lines[i].indent > indent) fail(lines[i].no, "indented further than the line it belongs to");
    return { kind: "map", pairs };
  }

  function inline(l: Line, from: number): Node {
    const s = l.text;
    const first = s.slice(from).trimStart()[0];
    if ("|>&*!".includes(first)) fail(l.no, `this page does not read YAML’s ${first}`);
    if (first === "{" || first === "[") {
      const [node, end] = flow(s, from, l.at, l.no);
      if (s.slice(end).trim()) fail(l.no, `did not expect “${s.slice(end).trim()}”`);
      return node;
    }
    return { kind: "scalar", text: unquote(s.slice(from).trim()) };
  }

  if (!lines.length) return { kind: "null" };
  const top = block(lines[0].indent);
  if (i < lines.length) fail(lines[i].no, "indented less than the line it belongs to");
  return top;
}

/** Takes one pair out of the text: out of its { }, or with its whole line. A map left empty goes too. */
export function cut(text: string, start: number, end: number): string {
  const before = text.slice(0, start);
  const after = text.slice(end);
  const comma = /^\s*,\s*/.exec(after);
  if (comma) return before + after.slice(comma[0].length);
  const back = /,\s*$/.exec(before);
  if (back && /^\s*}/.test(after)) return before.slice(0, back.index) + after;
  const from = before.lastIndexOf("\n") + 1;
  const nl = after.indexOf("\n");
  return text.slice(0, from) + (nl < 0 ? "" : after.slice(nl + 1));
}
