"""Is this copy of the toy shop's database good? Asks the copy itself."""
import sqlite3


def judge(copy, receipt):
    """receipt: asked of the live shop as the copy began"""
    address = f"file:{copy}?immutable=1"
    db = sqlite3.connect(address, uri=True)
    one = lambda sql: db.execute(sql).fetchone()[0]
    try:
        # 1. Are the pages in order?
        pages = one("PRAGMA integrity_check(1)") == "ok"
        # 2. Is everything there that was there before?
        orders = one("SELECT count(*) FROM orders")
        missing = max(0, receipt["orders"] - orders)
        # 3. Do two tables that must agree still agree?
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
