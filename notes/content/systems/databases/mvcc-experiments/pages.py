"""Shared by the scripts below: read a table's versions, snapshots and transaction outcomes from a server.

Needs the pageinspect extension and a superuser. MVCC_DSN names the server (see common.py).
"""
from common import connect
from visible import Snapshot, Version

LINES = """select '(' || p || ',' || lp || ')', t_xmin::text::int, t_xmax::text::int, t_attrs, t_infomask
from generate_series(0, pg_relation_size(%(t)s::text::regclass) / 8192 - 1) p,
     lateral heap_page_item_attrs(get_raw_page(%(t)s::text, p::int), %(t)s::text::regclass)
where lp_flags = 1 order by p, lp"""


def versions(conn, table):
    """[(ctid, Version, raw attributes)] of every version stored in the table's file."""
    return [(ctid, Version(xmin, xmax), attrs) for ctid, xmin, xmax, attrs, _ in conn.execute(LINES, {"t": table}).fetchall()]


def snapshot(conn):
    """The snapshot this connection's next statement would use, or already holds at repeatable read."""
    text = conn.execute("select pg_current_snapshot()::text").fetchone()[0]
    xmin, xmax, xip = text.split(":")
    return Snapshot(int(xmin), int(xmax), [int(x) for x in xip.split(",") if x])


def own_id(conn):
    return conn.execute("select pg_current_xact_id_if_assigned()::text::int").fetchone()[0]


def fates(conn, xids):
    got = conn.execute("select x, pg_xact_status(x::text::xid8) from unnest(%s::int[]) x", (sorted(xids),)).fetchall()
    return dict(got)
