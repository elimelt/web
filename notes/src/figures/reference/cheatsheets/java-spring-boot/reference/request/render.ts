// An HTTP request as it is sent, each part tied to what reads it. Drawn on a
// grid of characters: `at` is a column of the line above.
export interface Reader {
  at: number;
  /** The annotation as written in ReviewController.java. */
  label?: string;
  /** The Java type and name after it. */
  java?: string;
  /** Instead of a label: words for a part no annotation reads. */
  words?: string;
}
export interface Line {
  text: string;
  /** From this column on, nothing in the program reads the line. */
  unread?: number;
  readers?: Reader[];
}

export const REQUEST: Line[] = [
  {
    text: 'POST /books/7/reviews?notify=true HTTP/1.1',
    unread: 34,
    readers: [
      { at: 0, label: '@PostMapping' },
      { at: 6, label: '@RequestMapping("/books/{bookId}/reviews")' },
      { at: 12, label: '@PathVariable', java: 'long bookId' },
      { at: 22, label: '@RequestParam', java: 'boolean notify' },
    ],
  },
  { text: 'Host: localhost:8080', unread: 0 },
  { text: 'Accept-Language: en', readers: [{ at: 0, label: '@RequestHeader("Accept-Language")', java: 'String language' }] },
  { text: 'Cookie: user=eli', readers: [{ at: 8, label: '@CookieValue', java: 'String user' }] },
  { text: 'Content-Type: application/json', readers: [{ at: 0, words: 'tells Spring how to parse the body' }] },
  { text: '' },
  { text: '{"stars": 5, "text": "Reads well aloud"}', readers: [{ at: 0, label: '@Valid @RequestBody', java: 'NewReview review' }] },
];

const CH = 7.8, SIZE = 13, LINE = 21, STEP = 20, GAP = 9;
export const COLUMNS = 55;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

export function render(lines = REQUEST): string {
  const out: string[] = [];
  let y = SIZE;
  for (const { text, unread = text.length, readers = [] } of lines) {
    out.push(`<text class="sent" x="0" y="${y}">${esc(text.slice(0, unread))}<tspan class="unread">${esc(text.slice(unread))}</tspan></text>`);
    const from = y + 5;
    // The rightmost part comes first, so no line crosses a label.
    for (const r of [...readers].reverse()) {
      y += STEP;
      const x = (r.at + 0.5) * CH, to = (r.at + 2.6) * CH;
      out.push(`<path d="M${x} ${from}V${y - 4}H${to}"/>`,
        `<text x="${(r.at + 3) * CH}" y="${y}">${r.words
          ? `<tspan class="words">${r.words}</tspan>`
          : `<tspan class="reads">${esc(r.label!)}</tspan>${r.java ? ` ${esc(r.java)}` : ''}`}</text>`);
    }
    y += readers.length ? LINE + GAP : text ? LINE + 4 : 6;
  }
  const alt = lines.flatMap(({ text, readers = [] }) => readers.map((r) => `${text.slice(r.at).split(/[ ?/=:]/)[0] || text}: ${r.words ?? r.label}`)).join('; ');
  return `<svg viewBox="0 0 ${COLUMNS * CH} ${y - LINE + 2}" role="img" aria-label="${esc(`A POST request and what reads each part. ${alt}`)}">${out.join('')}</svg>`;
}
