"""The rating matrix for the AlsMatrix figure, from goodbooks-10k.

Ten widely rated books from different genres, and the eight users who rated
five or six of them, used at least three distinct rating values, and have the
largest spread (standard deviation) of ratings, ties broken by user id. Cells the user did not rate are empty.

  curl -fsSO https://raw.githubusercontent.com/zygmuntz/goodbooks-10k/6dd165b/ratings.csv
  python3 make_matrix.py ratings.csv > matrix.json
"""
import json, sys

import numpy as np

BOOKS = [  # (book_id, short label, title)
    (1, "Hunger G.", "The Hunger Games"),
    (2, "HP 1", "Harry Potter and the Sorcerer's Stone"),
    (3, "Twilight", "Twilight"),
    (4, "Mockingb.", "To Kill a Mockingbird"),
    (5, "Gatsby", "The Great Gatsby"),
    (7, "Hobbit", "The Hobbit"),
    (10, "Pride & P.", "Pride and Prejudice"),
    (13, "1984", "1984"),
    (26, "Da Vinci", "The Da Vinci Code"),
    (34, "50 Shades", "Fifty Shades of Grey"),
]
USERS = 8

def main(ratings_csv):
    a = np.loadtxt(ratings_csv, delimiter=",", skiprows=1, dtype=np.int32)
    col = {b: j for j, (b, _, _) in enumerate(BOOKS)}
    keep = np.isin(a[:, 1], list(col))
    rows = {}
    for u, b, r in a[keep]:
        rows.setdefault(int(u), {})[col[int(b)]] = int(r)
    cand = []
    for u, d in rows.items():
        if 5 <= len(d) <= 6 and len(set(d.values())) >= 3:
            cand.append((-float(np.std(list(d.values()))), u))
    cand.sort()
    users = sorted(u for _, u in cand[:USERS])
    matrix = [[rows[u].get(j, 0) for j in range(len(BOOKS))] for u in users]
    json.dump({
        "source": "goodbooks-10k ratings.csv (github.com/zygmuntz/goodbooks-10k, commit 6dd165b)",
        "books": [{"id": b, "label": l, "title": t} for b, l, t in BOOKS],
        "users": users,
        "ratings": matrix,
    }, sys.stdout, separators=(",", ":"))

if __name__ == "__main__":
    main(sys.argv[1])
