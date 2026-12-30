"""One awkward but honest value goes through five places that read text,
each time as a value, and has to come back as it went in."""
import html
import json
import sqlite3
import subprocess
import tempfile
from html.parser import HTMLParser
from pathlib import Path


def in_a_page(title):
    return "<h1>" + html.escape(title) + "</h1>"


def in_a_command(title):
    # A list, so no shell reads it. "--" ends the options.
    return subprocess.run(
        ["basename", "--", title],
        capture_output=True, text=True)


def in_sql(db, title):
    sql = "select title from recipes where title = ?"
    return db.execute(sql, (title,)).fetchall()


def in_a_path(folder, name):
    path = (folder / name).resolve()
    if not path.is_relative_to(folder.resolve()):
        raise ValueError("outside the folder")
    return path


def in_a_log(title):
    # One event, one line: a line break becomes \n.
    return json.dumps({"event": "search", "title": title})


class Text(HTMLParser):
    """What a browser would show: the text, and which tags it saw."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.shown, self.tags = "", []

    def handle_data(self, data):
        self.shown += data

    def handle_starttag(self, tag, attrs):
        self.tags.append(tag)


def check(title):
    db = sqlite3.connect(":memory:")
    db.execute("create table recipes (title text)")
    db.execute("insert into recipes values (?)", (title,))
    assert in_sql(db, title) == [(title,)]
    print("sql      one row, the same title")

    assert in_a_command(title).stdout == title + "\n"
    print("command  one argument, printed unchanged")

    page = Text()
    page.feed(in_a_page(title))
    assert (page.shown, page.tags) == (title, ["h1"])
    print("page     one heading, the same text:", in_a_page(title).replace("\n", "⏎"))

    line = in_a_log(title)
    assert "\n" not in line and json.loads(line)["title"] == title
    print("log      one line:", line)

    with tempfile.TemporaryDirectory() as home:
        folder = Path(home) / "photos"
        folder.mkdir()
        (folder / title).write_text("a photo")
        assert in_a_path(folder, title).read_text() == "a photo"
        assert in_a_path(folder, "2019/../cake.jpg") == folder.resolve() / "cake.jpg"
        try:
            in_a_path(folder, "../notes.txt")
        except ValueError as e:
            print("path     the photo opens; a name that leads out is refused:", e)
        else:
            raise AssertionError("a name led out of the folder")


if __name__ == "__main__":
    check("Tove's \"3 < 4\" soup & a\nsecond line; [old]")
