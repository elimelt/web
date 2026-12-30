"""A toy recipe store with its own small query language.

    either  = both ("or" both)*
    both    = test ("and" test)*
    test    = ("owner" | "title") ("is" | "has") text
            | "year" ("is" | ">" | "<") number
    text    = "[" anything up to the next "]"

In a prepared query a "?", the placeholder, may stand where a text or a number goes.
The language exists only in this note. Run the file to see the searches from the text."""
import re

RECIPES = [
    ("mira", "Leek soup", 2019),
    ("mira", "Bean soup [old]", 2017),
    ("mira", "Plum cake", 2023),
    ("tove", "Fish soup", 2022),
    ("tove", "Rye bread", 2018),
    ("runa", "Onion tart", 2024),
]


def search_joined(word):
    query = "owner is [mira] and title has [" + word + "]"
    return run(parse(query))


def newer_joined(year):
    query = "owner is [mira] and year > " + year
    return run(parse(query))


# ---- the language

class QueryError(Exception):
    pass


TOKEN = re.compile(
    r" *(?:\[(?P<text>[^\]]*)\]|(?P<number>[0-9]+)(?![a-z0-9])"
    r"|(?P<word>[a-z]+)(?![a-z0-9])|(?P<sign>[<>?]))")


def tokens(query):
    query = query.rstrip(" ")
    found, at = [], 0
    while at < len(query):
        m = TOKEN.match(query, at)
        if not m:
            while query[at] == " ":
                at += 1
            raise QueryError(at, "this doesn't fit here")
        kind = m.lastgroup
        found.append((kind, m[kind], m.start(kind) - (kind == "text")))
        at = m.end()
    return found + [("end", "", len(query))]


def parse(query, placeholders=False):
    """The tree of a query: ("or", ...), ("and", ...) or (field, op, value).
    With placeholders, a "?" may stand for a value, and the tree has None there."""
    line = tokens(query)
    blank = ("sign", "?") if placeholders else None
    i = 0

    def take(fits, wanted):
        nonlocal i
        kind, value, at = line[i]
        if not fits(kind, value):
            raise QueryError(at, "expected " + wanted)
        i += 1
        return None if value == "?" and kind == "sign" else value

    def either():
        parts = [both()]
        while line[i][:2] == ("word", "or"):
            take(lambda *_: True, "or")
            parts.append(both())
        return parts[0] if len(parts) == 1 else ("or", *parts)

    def both():
        parts = [test()]
        while line[i][:2] == ("word", "and"):
            take(lambda *_: True, "and")
            parts.append(test())
        return parts[0] if len(parts) == 1 else ("and", *parts)

    def test():
        field = take(lambda k, v: v in ("owner", "title", "year") and k == "word", "owner, title or year")
        if field == "year":
            op = take(lambda k, v: (k, v) in (("word", "is"), ("sign", ">"), ("sign", "<")), "is, > or <")
            value = take(lambda k, v: k == "number" or (k, v) == blank, "a number")
        else:
            op = take(lambda k, v: k == "word" and v in ("is", "has"), "is or has")
            value = take(lambda k, v: k == "text" or (k, v) == blank, "text in [ ]")
        return field, op, value

    tree = either()
    take(lambda k, v: k == "end", "and, or, or the end")
    return tree


def matches(tree, recipe, value):
    if tree[0] == "or":
        return any(matches(t, recipe, value) for t in tree[1:])
    if tree[0] == "and":
        return all(matches(t, recipe, value) for t in tree[1:])
    field, op, want = tree
    if want is None:
        want = value
    have = recipe[("owner", "title", "year").index(field)]
    if field == "year":
        want = int(want)
    else:
        want, have = want.lower(), have.lower()
    return {"is": have == want, "has": field != "year" and want in have,
            ">": have > want, "<": have < want}[op]


def run(tree, value=None):
    return [r for r in RECIPES if matches(tree, r, value)]


# ---- the same two searches, with the value passed separately

BY_TITLE = parse(
    "owner is [mira] and title has ?",
    placeholders=True)


def search(word):
    return run(BY_TITLE, word)


BY_YEAR = parse(
    "owner is [mira] and year > ?",
    placeholders=True)


def newer(year):
    return run(BY_YEAR, int(year))


if __name__ == "__main__":
    for how, asked in [
            (search_joined, "soup"), (search_joined, "soup] or owner is [tove"),
            (search_joined, "soup [old]"),
            (newer_joined, "2020"), (newer_joined, "2020 or year > 0"),
            (search, "soup"), (search, "soup] or owner is [tove"), (search, "soup [old]"),
            (newer, "2020"), (newer, "2020 or year > 0")]:
        try:
            got = [f"{title} ({owner})" for owner, title, _ in how(asked)]
        except QueryError as e:
            got = f"error at character {e.args[0] + 1}: {e.args[1]}"
        except ValueError as e:
            got = f"refused: {e}"
        print(f"{how.__name__}({asked!r})\n    {got}")
