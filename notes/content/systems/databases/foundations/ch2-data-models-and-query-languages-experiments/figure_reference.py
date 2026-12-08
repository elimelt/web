"""Reference results for the within-stepper figure, computed by SQLite.

Builds the figure's graph (Kleppmann's Figure 2-5 plus Canada, Utah and Wales)
in the book's vertices/edges schema with JSON properties, runs the book's
Example 2-5 query, the recursive CTEs with an iteration counter, the upward
UNION ALL evaluation and the document query, and writes what each iteration
produced. The figure's tests compare its TypeScript model against this file.

    python3 figure_reference.py > figure_reference.json
"""

import json
import sqlite3

LOCATIONS = [  # name, parent
    ("North America", None), ("Europe", None),
    ("United States", "North America"), ("Canada", "North America"),
    ("United Kingdom", "Europe"), ("France", "Europe"),
    ("Idaho", "United States"), ("Utah", "United States"),
    ("England", "United Kingdom"), ("Wales", "United Kingdom"),
    ("Bourgogne", "France"), ("London", "England"), ("Beaune", "Bourgogne"),
]
PEOPLE = [("Lucy", "Idaho", "London"), ("Alain", "Beaune", "London")]  # name, born_in, lives_in

conn = sqlite3.connect(":memory:")
conn.executescript(
    """
    CREATE TABLE vertices (vertex_id integer PRIMARY KEY, properties json);
    CREATE TABLE edges (edge_id integer PRIMARY KEY, tail_vertex integer REFERENCES vertices (vertex_id),
                        head_vertex integer REFERENCES vertices (vertex_id), label text, properties json);
    CREATE INDEX edges_tails ON edges (tail_vertex);
    CREATE INDEX edges_heads ON edges (head_vertex);
    """
)
vid = {}
for name, _ in LOCATIONS:
    vid[name] = len(vid)
    conn.execute("INSERT INTO vertices VALUES (?, ?)", (vid[name], json.dumps({"type": "location", "name": name})))
for name, _, _ in PEOPLE:
    vid[name] = len(vid)
    conn.execute("INSERT INTO vertices VALUES (?, ?)", (vid[name], json.dumps({"type": "person", "name": name})))
for name, parent in LOCATIONS:
    if parent:
        conn.execute("INSERT INTO edges (tail_vertex, head_vertex, label) VALUES (?, ?, 'within')", (vid[name], vid[parent]))
for name, born, lives in PEOPLE:
    conn.execute("INSERT INTO edges (tail_vertex, head_vertex, label) VALUES (?, ?, 'born_in')", (vid[name], vid[born]))
    conn.execute("INSERT INTO edges (tail_vertex, head_vertex, label) VALUES (?, ?, 'lives_in')", (vid[name], vid[lives]))

NAME = "SELECT properties ->> 'name' FROM vertices WHERE vertex_id = ?"


def name(v):
    return conn.execute(NAME, (v,)).fetchone()[0]


# Example 2-5 of the book (SQLite accepts PostgreSQL's ->> operator since 3.38).
BOOK = """
WITH RECURSIVE
  in_usa(vertex_id) AS (
      SELECT vertex_id FROM vertices WHERE properties ->> 'name' = 'United States'
    UNION
      SELECT edges.tail_vertex FROM edges
        JOIN in_usa ON edges.head_vertex = in_usa.vertex_id
        WHERE edges.label = 'within'
  ),
  in_europe(vertex_id) AS (
      SELECT vertex_id FROM vertices WHERE properties ->> 'name' = 'Europe'
    UNION
      SELECT edges.tail_vertex FROM edges
        JOIN in_europe ON edges.head_vertex = in_europe.vertex_id
        WHERE edges.label = 'within'
  ),
  born_in_usa(vertex_id) AS (
    SELECT edges.tail_vertex FROM edges
      JOIN in_usa ON edges.head_vertex = in_usa.vertex_id
      WHERE edges.label = 'born_in'
  ),
  lives_in_europe(vertex_id) AS (
    SELECT edges.tail_vertex FROM edges
      JOIN in_europe ON edges.head_vertex = in_europe.vertex_id
      WHERE edges.label = 'lives_in'
  )
SELECT vertices.properties ->> 'name'
FROM vertices
  JOIN born_in_usa ON vertices.vertex_id = born_in_usa.vertex_id
  JOIN lives_in_europe ON vertices.vertex_id = lives_in_europe.vertex_id
"""

LAYERS = """
WITH RECURSIVE t(vertex_id, iteration) AS (
    SELECT vertex_id, 0 FROM vertices WHERE properties ->> 'name' = ?
  UNION
    SELECT edges.tail_vertex, t.iteration + 1 FROM edges
      JOIN t ON edges.head_vertex = t.vertex_id WHERE edges.label = 'within'
)
SELECT iteration, vertex_id FROM t
"""

UP = """
WITH RECURSIVE up(person, loc, kind, iteration) AS (
    SELECT tail_vertex, head_vertex, label, 0 FROM edges WHERE label IN ('born_in', 'lives_in')
  UNION ALL
    SELECT up.person, e.head_vertex, up.kind, up.iteration + 1 FROM up
      JOIN edges e ON e.tail_vertex = up.loc WHERE e.label = 'within'
)
SELECT iteration, person, kind, loc FROM up
"""

ANCESTORS = """
WITH RECURSIVE a(vertex_id, k) AS (
    SELECT ?, 0
  UNION ALL
    SELECT e.head_vertex, a.k + 1 FROM a JOIN edges e ON e.tail_vertex = a.vertex_id WHERE e.label = 'within'
)
SELECT vertex_id FROM a ORDER BY k
"""


def layers(root):
    out = {}
    for it, v in conn.execute(LAYERS, (root,)):
        out.setdefault(it, []).append(name(v))
    return [sorted(out[i]) for i in sorted(out)]


up = {}
for it, person, kind, loc in conn.execute(UP):
    up.setdefault(it, []).append([name(person), kind, name(loc)])

conn.execute("CREATE TABLE people_docs (doc json)")
docs = []
for pname, born, lives in PEOPLE:
    doc = {
        "name": pname,
        "born_in": [name(v) for (v,) in conn.execute(ANCESTORS, (vid[born],))],
        "lives_in": [name(v) for (v,) in conn.execute(ANCESTORS, (vid[lives],))],
    }
    docs.append(doc)
    conn.execute("INSERT INTO people_docs VALUES (?)", (json.dumps(doc),))
doc_answer = [r[0] for r in conn.execute(
    """SELECT doc ->> 'name' FROM people_docs
       WHERE EXISTS (SELECT 1 FROM json_each(doc, '$.born_in') WHERE value = 'United States')
         AND EXISTS (SELECT 1 FROM json_each(doc, '$.lives_in') WHERE value = 'Europe')"""
)]

json.dump(
    {
        "sqlite": sqlite3.sqlite_version,
        "locations": LOCATIONS,
        "people": PEOPLE,
        "book_query": sorted(r[0] for r in conn.execute(BOOK)),
        "in_usa_layers": layers("United States"),
        "in_europe_layers": layers("Europe"),
        "up_layers": [sorted(up[i]) for i in sorted(up)],
        "documents": docs,
        "document_query": doc_answer,
    },
    __import__("sys").stdout,
    indent=1,
)
print()
