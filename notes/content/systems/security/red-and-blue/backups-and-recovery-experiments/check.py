"""Checks a restored copy of the toy shop's database by querying the copy."""
import sqlite3


def judge(copy, receipt):
    """receipt: counts from the live shop as the copy began"""
    address = f"file:{copy}?immutable=1"
    db = sqlite3.connect(address, uri=True)
    one = lambda sql: db.execute(sql).fetchone()[0]
    try:
        # 1. The page structure is intact.
        pages = one("PRAGMA integrity_check(1)") == "ok"
        # 2. No order in the receipt is missing.
        orders = one("SELECT count(*) FROM orders")
        missing = max(0, receipt["orders"] - orders)
        # 3. The stock and orders tables agree.
        left = one("SELECT sum(n) FROM stock")
        sold = receipt["delivered"] - left
        agree = sold == orders
    except sqlite3.DatabaseError as error:
        return {"good": False, "error": str(error)}
    finally:
        db.close()
    return dict(good=pages and missing == 0 and agree,
                pages=pages, orders=orders, missing=missing,
                sold=sold, agree=agree)
