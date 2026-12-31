import assert from "node:assert/strict";
import { test } from "node:test";
import { align, rewrite, seen, type Piece } from "./align.ts";

// Elements are names here; how far out each is written with dots: "p", "p.a", "p.strong".
const depth = (e: string) => e.split(".").length - 1;
const place = { depth, code: (e: string) => e.endsWith("code"), mdx: true };
const t = (text: string, el = "p"): Piece<string> => ({ text, in: el, ...(el.endsWith("code") ? { code: true } : {}) });
const link = (...kids: Piece<string>[]): Piece<string> => ({ link: kids, el: "p.a" });

/** What typing makes of a source, given the block before and after. */
function typed(source: string, before: Piece<string>[], after: Piece<string>[], more = {}): string {
  const tied = align(source, before);
  assert.ok(tied, source);
  return rewrite(source, tied, seen(after, tied.units), { ...place, ...more });
}

const S = "The [[a/b|chain rule]] gives **two** terms, `f(x)` and $x^2$, in all.";
const P = (a = "The ", l = "chain rule", b = " gives ", s = "two", c = " terms, ", code = "f(x)", d = " and ", e = ", in all."): Piece<string>[] => [t(a), ...(l ? [link(t(l, "p.a"))] : []), t(b), ...(s ? [t(s, "p.strong")] : []), t(c), t(code, "p.code"), t(d), { atom: "math", tex: "x^2", el: "p.m" }, t(e)];

test("words change where they stand, in links, bold and code", () => {
  assert.equal(typed(S, P(), P()), S);
  assert.equal(typed(S, P(), P("The ", "product rule")), S.replace("chain", "product"));
  assert.equal(typed(S, P(), P("The ", "chain rule", " gives ", "three")), S.replace("two", "three"));
  assert.equal(typed(S, P(), P("The ", "chain rule", " always gives ")), S.replace(" gives", " always gives"));
  assert.equal(typed(S, P(), P(undefined, undefined, undefined, undefined, undefined, "g(x)")), S.replace("f(x)", "g(x)"));
  assert.equal(typed(S, P(), P(undefined, undefined, undefined, undefined, undefined, undefined, undefined, " in all.")), S.replace("$,", "$"));
});

test("a link or bold with nothing left goes with its marks", () => {
  assert.equal(typed(S, P(), P("The ", "", "gives ")), S.replace("[[a/b|chain rule]] ", ""));
  assert.equal(typed(S, P(), P("The ", "chain rule", " gives ", "", "terms, ")), S.replace("**two** ", ""));
});

test("a brace or a less-than sign typed in a .mdx note is escaped, but not in maths or code", () => {
  assert.equal(typed("a b", [t("a b")], [t("a < {b}")]), "a \\< \\{b\\}");
  assert.equal(typed("a b", [t("a b")], [t("a $\\frac{1}{2}$ b")]), "a $\\frac{1}{2}$ b");
  assert.equal(typed("| a |", [t("a")], [t("a|b")], { cell: true }), "| a\\|b |");
});

test("what the source hides is found: escapes, entities, tags, line breaks, a link by its target", () => {
  const source = "1&nbsp;KB of \\{x\\}<Side>See [[notes/tcp]] &\n  more.</Side>";
  const before = [t("1\u00a0KB of {x}"), t("See ", "p.small"), { link: [t("TCP in depth", "p.small.a")], el: "p.small.a" }, t(" &\nmore.", "p.small")];
  const tied = align(source, before)!;
  assert.equal(tied.units.filter((u) => u.atom).length, 1);
  assert.equal(rewrite(source, tied, seen([...before.slice(0, 3), t(" & less.", "p.small")], tied.units), place), "1&nbsp;KB of \\{x\\}<Side>See [[notes/tcp]] &\n  less.</Side>");
});

test("a block that can't be tied is refused, not guessed at", () => {
  assert.equal(align("one two", [t("one three")]), null);
  assert.equal(align("one two three", [t("one two")]), null);
  assert.equal(align("$x$ is", [{ atom: "math", tex: "y", el: "m" }, t(" is")]), null);
});

test("Enter in a quote starts the next lines with its mark", () => {
  assert.equal(typed("one two", [t("one two")], [t("one\n\ntwo")], { lead: "> " }), "one\n>\n> two");
});
