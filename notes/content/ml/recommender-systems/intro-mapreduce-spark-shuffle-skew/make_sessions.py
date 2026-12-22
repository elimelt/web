"""Sessions for the ShuffleSkew figure, from goodbooks-10k.

goodbooks-10k's ratings.csv "contains ratings sorted by time" (its README), so a
maximal run of consecutive rows by one user is a set of books that user rated
in one sitting. Each run is treated as one session. Runs of a single book emit
no pairs and are left out. The window is the 400 multi-book sessions centred
on the longest run in the file (176 books), so that it contains one.

  curl -fsSO https://raw.githubusercontent.com/zygmuntz/goodbooks-10k/6dd165b/ratings.csv
  curl -fsSO https://raw.githubusercontent.com/zygmuntz/goodbooks-10k/6dd165b/books.csv
  python3 make_sessions.py ratings.csv books.csv > sessions.json
"""
import csv, json, re, sys

import numpy as np

WINDOW = 400
TITLES = 200  # short titles for the most-rated books (book_id 1..200)

def short(title):
    m = re.match(r"^(.*?)\s*\((.+?),\s*#([\d.]+)\)\s*$", title)
    if m:
        main = m.group(1).strip()
        return main if len(main) <= 22 else f"{m.group(2)} #{m.group(3)}"
    title = re.sub(r"\s+", " ", title).strip()
    return title if len(title) <= 30 else title[:29].rstrip() + "…"

def main(ratings_csv, books_csv):
    a = np.loadtxt(ratings_csv, delimiter=",", skiprows=1, dtype=np.int32)
    user = a[:, 0]
    brk = np.flatnonzero(np.diff(user) != 0) + 1
    starts = np.r_[0, brk]
    ends = np.r_[brk, len(user)]
    lens = ends - starts
    multi = np.flatnonzero(lens >= 2)
    longest = int(np.argmax(lens))
    pos = int(np.searchsorted(multi, longest))
    sel = multi[max(0, pos - WINDOW // 2): pos + WINDOW // 2]
    sessions = [list(dict.fromkeys(a[starts[s]:ends[s], 1].tolist())) for s in sel]
    titles = {}
    with open(books_csv, newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            if int(row["book_id"]) <= TITLES:
                titles[row["book_id"]] = short(row["title"])
    out = {
        "source": "goodbooks-10k ratings.csv (github.com/zygmuntz/goodbooks-10k, commit 6dd165b)",
        "rule": "a session is a maximal run of consecutive rows by one user in the time-ordered file; single-book runs dropped",
        "first_row": int(starts[sel[0]]) + 2,
        "last_row": int(ends[sel[-1]]) + 1,
        "sessions": [" ".join(map(str, s)) for s in sessions],
        "titles": titles,
    }
    json.dump(out, sys.stdout, ensure_ascii=False, separators=(",", ":"))

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
