"""A toy distribution path from source to user, changed at one point at a time.

Five points where a change can be made, five checks, and a record of
which check detects which change. The packages are short texts. The
signatures are keyed hashes that stand in for real ones; as on npm,
the registry signs what was uploaded to it.
"""
import hashlib
import hmac
import json
import pathlib

SOURCE = "add up the prices"
PLACES = ["source", "build", "upload", "mirror", "later"]


def h(text):
    return hashlib.sha256(text.encode()).hexdigest()


def sign(key, text):
    return hmac.new(key, text.encode(), "sha256").hexdigest()


def build(source):
    return f"program that does this: {source}"


def distribute(change):
    """What each point holds if the text is changed at `change`."""
    def pass_on(place, text):
        return text + ", and one more" if place == change else text

    source = pass_on("source", SOURCE)
    built = pass_on("build", build(source))
    # The builder states: this output came from that source.
    statement = sign(b"builder", h(source) + h(built))
    uploaded = pass_on("upload", built)
    signature = sign(b"registry", h(uploaded))
    served = pass_on("mirror", uploaded)
    locked = h(served)
    received = pass_on("later", served)
    return locals()


def checks(r):
    """True where the check passes."""
    got = r["received"]
    return {
        "lock": h(got) == r["locked"],
        "signature": sign(b"registry", h(got)) == r["signature"],
        "statement": sign(b"builder", h(r["source"]) + h(got))
        == r["statement"],
        # Starts from the public source, not from anything uploaded.
        "rebuild": build(r["source"]) == got,
        # A reviewer who knows what the project is meant to do.
        "reading": r["source"] == SOURCE,
    }


if __name__ == "__main__":
    assert all(checks(distribute(None)).values())
    table = {place: {name: not ok
                     for name, ok in checks(distribute(place)).items()}
             for place in PLACES}
    here = pathlib.Path(__file__).parent
    (here / "custody.json").write_text(json.dumps(table, indent=1) + "\n")
    names = list(table["source"])
    print("changed at".ljust(12) + "".join(n.ljust(11) for n in names))
    for place, row in table.items():
        print(place.ljust(12) + "".join(
            ("detects" if row[n] else "-").ljust(11) for n in names).rstrip())
