"""Record the plans shown in the note, with counts and no times.

The query always asks for Norwegian customers and their orders of the last
week. Two more filters, on currency and language, are true of every
Norwegian customer, so they never change the answer. Each combination runs
without and with an index on orders.cust_id, and without and with statistics
that cover the three columns together. A four-table join also runs once,
with the primary keys as its only indexes.

Load shop.sql first. Run: python3 record_plans.py plans.json
(about five minutes, nearly all in one plan)
SHOP_DSN names the server; the note used PostgreSQL 16.16 with default
settings but shared_buffers=1GB, jit=off and no parallel workers.
"""
import json
import os
import sys

import psycopg

DSN = os.environ.get("SHOP_DSN", "host=localhost user=postgres dbname=shop")
WEEK = """select sum(o.total)
from customers c join orders o on o.cust_id = c.id
where o.placed > '2026-12-21' and c.country = 'NO'"""
EXTRA = {"currency": " and c.currency = 'NOK'", "language": " and c.language = 'nb'"}
FOUR = """select sum(o.total)
from customers c join orders o on o.cust_id = c.id
join lines l on l.order_id = o.id
join products p on p.id = l.product_id
where c.country = 'NO' and p.category = 'phones'"""
KEEP = ("Node Type", "Relation Name", "Index Name", "Total Cost", "Plan Rows",
        "Actual Rows", "Actual Loops", "Rows Removed by Filter",
        "Rows Removed by Join Filter", "Shared Hit Blocks", "Shared Read Blocks")


def trim(node):
    out = {k: node[k] for k in KEEP if k in node}
    if "Plans" in node:
        out["Plans"] = [trim(p) for p in node["Plans"]]
    return out


def explain(c, sql):
    how = "explain (analyze, buffers, timing off, summary off, format {}) "
    plan = c.execute(how.format("json") + sql).fetchone()[0][0]["Plan"]
    text = c.execute("explain " + sql).fetchall()
    return {"plan": trim(plan), "text": [t[0] for t in text]}


def rows_read(node):
    """Rows the scans looked at, counting every repetition."""
    here = 0
    if "Relation Name" in node:
        kept = node["Actual Rows"] + node.get("Rows Removed by Filter", 0)
        here = kept * node["Actual Loops"]
    return here + sum(rows_read(p) for p in node.get("Plans", []))


def main(out):
    res = {"week": {}, "sums": []}
    with psycopg.connect(DSN, autocommit=True) as c:
        res["version"] = c.execute("show server_version").fetchone()[0]
        # One ANALYZE for every state, so that only the statistics object and
        # the index differ between them, never the sample.
        c.execute("drop index if exists orders_cust")
        c.execute("drop statistics if exists norway")
        c.execute("create statistics norway on country, currency, language from customers")
        c.execute("analyze")

        def week(index, stats):
            for extra in ((), ("currency",), ("language",), ("currency", "language")):
                sql = WEEK + "".join(EXTRA[e] for e in extra)
                r = explain(c, sql)
                r["rows_read"] = rows_read(r["plan"])
                key = "+".join(("country",) + extra)
                key += ("/index" if index else "") + ("/stats" if stats else "")
                res["week"][key] = r
                print(key, r["rows_read"], flush=True)
        week(False, True)
        c.execute("create index orders_cust on orders (cust_id)")
        week(True, True)
        c.execute("drop statistics norway")
        week(True, False)
        c.execute("drop index orders_cust")
        week(False, False)
        res["four"] = explain(c, FOUR)
        # The true size of every connected set of the four filtered tables.
        T = {"C": ("customers c", "c.country = 'NO'"), "O": ("orders o", None),
             "L": ("lines l", None), "P": ("products p", "p.category = 'phones'")}
        J = {"CO": "o.cust_id = c.id", "OL": "l.order_id = o.id", "LP": "p.id = l.product_id"}
        res["sizes"] = {}
        for s in ("C", "O", "L", "P", "CO", "OL", "LP", "COL", "OLP", "COLP"):
            conds = [T[t][1] for t in s if T[t][1]] + [J[j] for j in J if j in s]
            q = "from " + ", ".join(T[t][0] for t in s)
            q += " where " + " and ".join(conds) if conds else ""
            guess = c.execute("explain (format json) select 1 " + q).fetchone()[0][0]["Plan"]["Plan Rows"]
            true = c.execute("select count(*) " + q).fetchone()[0]
            res["sizes"][s] = {"guess": guess, "true": true}
            print(s, guess, true, flush=True)
        res["mean_cust"] = c.execute(
            "select attname, n_distinct, most_common_freqs[1:2] from pg_stats where tablename='customers'").fetchall()
    json.dump(res, open(out, "w"), indent=1)


if __name__ == "__main__":
    main(sys.argv[1])
