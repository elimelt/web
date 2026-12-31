"""Prints SQLite's bytecode for one query with a bound value and with a literal.
Run: python3 explain.py > explain.txt"""
import sqlite3

db = sqlite3.connect(":memory:")


def program(value, parameters=()):
    rows = db.execute(f"EXPLAIN SELECT sql FROM sqlite_schema WHERE name = {value}", parameters)
    return [row[:7] for row in rows]


print("SQLite", sqlite3.sqlite_version)
bound, literal = program("?", (None,)), program("'users'")
for title, rows in (("name = ?", bound), ("name = 'users'", literal)):
    print(f"\n{title}\naddr  opcode       p1  p2  p3  p4        p5")
    for addr, opcode, p1, p2, p3, p4, p5 in rows:
        print(f"{addr:<4}  {opcode:<11}  {p1:<2}  {p2:<2}  {p3:<2}  {p4 or '':<8}  {p5}")
print("\ninstructions that differ:", [a[0] for a, b in zip(bound, literal, strict=True) if a != b])
