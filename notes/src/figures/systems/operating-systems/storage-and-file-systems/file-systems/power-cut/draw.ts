// A file drawn as the runs of letters that the replay read back: N new text,
// O old text, S what a deleted file left in a block. Shared by the figures.

const SAYS: Record<string, string> = { N: "new text", O: "old text", S: "another file’s old bytes" };

export const parts = (runs: string): [string, number][] =>
  runs === "empty" ? [] : runs.split(" ").map((r) => [r[0], Number(r.slice(1))]);

export function inWords(runs: string): string {
  const p = parts(runs);
  if (!p.length) return "empty, 0 bytes";
  if (p.length === 1) return `${SAYS[p[0][0]]}, ${p[0][1].toLocaleString("en-US")} bytes`;
  return p.map(([c, n]) => `${n.toLocaleString("en-US")} bytes of ${SAYS[c]}`).join(", then ");
}

/** The file as a strip of its own letters. `whole` is the number of bytes that fill the strip. */
export function fileStrip(runs: string, whole = 6000): string {
  const p = parts(runs);
  const boxes = p
    .map(([c, n]) => `<i class="${c === "N" ? "new" : c === "O" ? "old" : "left"}" style="width:${((n / whole) * 100).toFixed(2)}%">${c.repeat(60)}</i>`)
    .join("");
  return `<span class="file-strip${p.length ? "" : " none"}" aria-hidden="true">${boxes}</span>`;
}
