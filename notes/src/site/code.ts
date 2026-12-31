// Long lines of code wrap on a phone, and the rest of a wrapped line hangs
// under its own indent. The page needs to know how deep each line starts.
type El = { type: string; tagName?: string; properties: Record<string, unknown>; children?: El[]; value?: string };

const content = (node: El): string => (node.type === "text" ? node.value! : (node.children ?? []).map(content).join(""));

/** Drawings and program output keep their columns; code may wrap. */
const FIXED = new Set(["text", "plaintext", "txt", "plain", "console", "ansi", ""]);

export const hangingIndent = {
  name: "hanging-indent",
  pre(this: { options: { lang: string; meta?: { __raw?: string } } }, node: El) {
    node.properties[FIXED.has(this.options.lang) ? "data-fixed" : "data-wrap"] = "";
    // Where the fence stands in the note's source (spans() in markdown.ts).
    const span = /\bspan=(\d+\+\d+)/.exec(this.options.meta?.__raw ?? "")?.[1];
    if (span) node.properties["data-md"] = span;
  },
  line(node: El) {
    const indent = /^ */.exec(content(node).replace(/\t/g, "    "))![0].length;
    if (indent) node.properties.style = `--in:${indent}ch`;
  },
};

/** How code is coloured, for fences and for <Listing>. */
export const shiki = {
  themes: { light: "github-light-default", dark: "github-dark-default" },
  defaultColor: false,
  transformers: [hangingIndent],
} as const;
