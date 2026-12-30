// Markup for the two trees: the same input joined into the query text on the
// left, passed beside it on the right. Everything the reader typed is escaped
// here before it becomes part of the page.
import { esc } from "#lib/format.ts";
import { bound, isJoin, joined, PLANS, RECIPES, type Node, type Place, type Ask, type Token } from "./model.ts";

const CHAR = 7.5, LINE = 17, PAD = 8, GAP = 12, DROP = 30, JOIN_W = 44, JOIN_H = 26;

/** Breaks a value into lines of at most 16 characters, at spaces where there are some. */
function lines(s: string): string[] {
  const out = [""];
  for (const word of s.match(/ *[^ ]+| +$/g) ?? []) {
    for (const piece of word.match(/[^]{1,16}/gu) ?? []) {
      if (out[out.length - 1] && (out[out.length - 1] + piece).length > 16) out.push(piece.trimStart());
      else out[out.length - 1] += piece;
    }
  }
  return out;
}

interface Drawn { w: number; h: number; top: number; svg: (x: number, y: number) => string }

function draw(n: Node, mine: (t: Token) => boolean, passed: string | null): Drawn {
  if (!isJoin(n)) {
    const theirs = passed !== null || mine(n.value);
    const text = lines(passed ?? n.value.text);
    const empty = text.length === 1 && !text[0].trim();
    if (empty) text[0] = "(empty)";
    const head = `${n.field.text} ${n.op.text}`;
    const w = Math.max(head.length, ...text.map((t) => [...t].length)) * CHAR + 2 * PAD;
    const h = (1 + text.length) * LINE + 2 * PAD - 4;
    return {
      w, h, top: w / 2,
      svg: (x, y) =>
        `<rect class="${mine(n.field) ? "box mine" : "box"}" x="${x}" y="${y}" width="${w}" height="${h}" rx="5"/>` +
        `<text class="${mine(n.field) ? "mine" : "head"}" x="${x + w / 2}" y="${y + PAD + 10}">${esc(head)}</text>` +
        text.map((t, i) => `<text class="${empty ? "none" : theirs ? "mine" : "value"}" x="${x + w / 2}" y="${y + PAD + 10 + LINE * (i + 1)}">${esc(t)}</text>`).join(""),
    };
  }
  const kids = n.parts.map((p) => draw(p, mine, passed !== null && !isJoin(p) && p.value.text === "?" ? passed : null));
  const w = kids.reduce((s, k) => s + k.w, GAP * (kids.length - 1));
  const tops: number[] = [];
  let at = 0;
  for (const k of kids) { tops.push(at + k.top); at += k.w + GAP; }
  const top = (tops[0] + tops[tops.length - 1]) / 2;
  const own = n.joins.every(mine);
  return {
    w, top, h: JOIN_H + DROP + Math.max(...kids.map((k) => k.h)),
    svg: (x, y) => {
      let left = x;
      const under = kids.map((k, i) => {
        const cx = x + tops[i];
        const by = i > 0 ? n.joins[i - 1] : n.joins[0];
        const line = `<path class="${mine(by) ? "line mine" : "line"}" d="M${x + top} ${y + JOIN_H}V${y + JOIN_H + DROP / 2}H${cx}V${y + JOIN_H + DROP}"/>`;
        const drawn = k.svg(left, y + JOIN_H + DROP);
        left += k.w + GAP;
        return line + drawn;
      });
      return (
        under.join("") +
        `<rect class="${own ? "join mine" : "join"}" x="${x + top - JOIN_W / 2}" y="${y}" width="${JOIN_W}" height="${JOIN_H}" rx="13"/>` +
        `<text class="${own ? "mine" : "by"}" x="${x + top}" y="${y + 17}">${n.by}</text>`
      );
    },
  };
}

const say = (n: Node, passed: string): string =>
  isJoin(n) ? `(${n.parts.map((p) => say(p, passed)).join(` ${n.by} `)})` : `${n.field.text} ${n.op.text} “${n.value.text === "?" ? passed : n.value.text}”`;

function tree(n: Node, mine: (t: Token) => boolean, passed: string | null): string {
  const d = draw(n, mine, passed);
  const w = Math.ceil(d.w + 4), h = Math.ceil(d.h + 4);
  return `<svg viewBox="-2 -2 ${w} ${h}" width="${w}" height="${h}" style="min-width:${Math.round(w * 0.72)}px" role="img" aria-label="${esc(say(n, passed ?? ""))}">${d.svg(0, 0)}</svg>`;
}

function finds(found: number[]): string {
  if (!found.length) return `<p class="finds"><span>Finds</span> nothing</p>`;
  const items = found.map((i) => {
    const [owner, title] = RECIPES[i];
    return owner === "mira" ? `<li>${esc(title)}</li>` : `<li class="other">${esc(title)}, <b>${owner}’s</b></li>`;
  });
  return `<div class="finds"><span>Finds</span><ul>${items.join("")}</ul></div>`;
}

export function said(s: Ask): string {
  const l = joined(s);
  const filter = !s.clean ? "" : l.taken ? `The filter took out ${l.taken} character${l.taken > 1 ? "s" : ""}. ` : "The filter had nothing to take out. ";
  if (!("tree" in l.parsed)) return `${filter}No tree. The parser stops at character ${l.parsed.at + 1}, and nothing runs.`;
  return filter + (l.planned ? "The planned tree." : "Not the planned tree: the visitor wrote part of it.");
}

export function trees(s: Ask): string {
  const l = joined(s);
  const stop = "at" in l.parsed ? l.parsed.at : -1;
  // The query in three stretches: the program's, the reader's, the program's.
  const parts = ["", "", ""];
  for (const { 0: c, index } of l.query.matchAll(/./gu)) {
    parts[index < l.from ? 0 : index < l.to ? 1 : 2] += index === stop ? `<b class="stop">${esc(c)}</b>` : esc(c);
  }
  if ("at" in l.parsed && !parts.join("").includes(`class="stop"`)) parts[2] += `<b class="stop">end</b>`;
  const mine = (t: Token) => t.from >= l.from && t.from < l.to;
  const r = bound(s);
  return `<section class="joined"><h4>Joined into the text</h4>
<p class="query"><code>${parts[0]}<mark>${parts[1]}</mark>${parts[2]}</code></p>
<div class="tree">${"tree" in l.parsed ? tree(l.parsed.tree, mine, null) : `<p class="no">no tree</p>`}</div>
<p class="said">${said(s)}</p>
${finds(l.found)}</section>
<section class="passed"><h4>Passed as a value</h4>
<p class="query"><code>${esc(PLANS[s.place])}</code><br><code>? = <mark>${esc(r.value)}</mark></code></p>
<div class="tree">${tree(r.tree, () => false, r.value)}</div>
<p class="said">The planned tree.${r.refused ? " But the input isn’t a number, so it can’t fill this placeholder, and nothing runs." : ""}</p>
${finds(r.found)}</section>`;
}

const TABS: Record<Place, string> = { title: "Title has", year: "Newer than" };

export function render(s: Ask, off = false): string {
  const dis = off ? " disabled" : "";
  return `<div class="ask">
<div class="tabs" role="group" aria-label="Which search box">${(Object.keys(TABS) as Place[]).map((p) => `<button type="button" data-place="${p}" aria-pressed="${p === s.place}"${dis}>${TABS[p]}</button>`).join("")}</div>
<input type="text" name="typed" value="${esc(s.typed)}" maxlength="60" aria-label="What the visitor types" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"${dis}>
<label><input type="checkbox" name="clean"${s.clean ? " checked" : ""}${dis}> Filter the joined one: take out <code>[</code> and <code>]</code></label>
</div>
<div class="pair" data-part="pair">${trees(s)}</div>
<p class="live" data-part="live" aria-live="polite"></p>`;
}
