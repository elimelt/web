"""Runs SQL statements from standard input, a JSON list, on the page's shop. Prints the rows of each.

The figures' tests use it for SQL that a figure writes while it is being used.
"""

import json
import sys

from check import shop

db = shop()
print(json.dumps([db.execute(sql).fetchall() for sql in json.load(sys.stdin)]))
