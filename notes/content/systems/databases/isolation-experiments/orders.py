"""Run every order of two three-statement transactions on real servers.

Each program is a pair of transactions, A and B, of three statements each, so
there are 20 orders in which the statements can be sent. Every order runs at
every isolation level of PostgreSQL and MySQL (InnoDB). One connection per
transaction. A statement is sent only when the server has answered the one
before it, or reports that it is waiting for a lock (pg_locks, or
performance_schema.data_lock_waits), so no time limit decides what counts as
"waiting". Statements of a waiting transaction queue behind it.

  python3 orders.py --pg "host=/tmp/pg port=5876 user=postgres" \
      --mysql /tmp/my.sock --out orders.json
"""
import argparse, itertools, json, queue, threading, time
import psycopg, pymysql

LEVELS = {"pg": ["READ COMMITTED", "REPEATABLE READ", "SERIALIZABLE"],
          "mysql": ["READ UNCOMMITTED", "READ COMMITTED",
                    "REPEATABLE READ", "SERIALIZABLE"]}
SETUP = {
    "oncall": ["CREATE TABLE t (name varchar(8) PRIMARY KEY, on_call int NOT NULL)",
               "INSERT INTO t VALUES ('alice', 1), ('bob', 1)"],
    "counter": ["CREATE TABLE t (id int PRIMARY KEY, n int NOT NULL)",
                "INSERT INTO t VALUES (1, 100)"],
    "transfer": ["CREATE TABLE t (id varchar(8) PRIMARY KEY, amount int NOT NULL)",
                 "INSERT INTO t VALUES ('a', 50), ('b', 50)"],
    "booking": ["CREATE TABLE t (id int PRIMARY KEY, room int NOT NULL, hour int NOT NULL, who varchar(8))",
                "CREATE INDEX room_hour ON t (room, hour)",
                "INSERT INTO t VALUES (1, 1, 8, 'carol'), (2, 1, 10, 'dan')"],
}
FINAL = {"oncall": "SELECT name, on_call FROM t ORDER BY name",
         "counter": "SELECT 'n', n FROM t",
         "transfer": "SELECT id, amount FROM t ORDER BY id",
         "booking": "SELECT who, 1 FROM t WHERE hour = 9 ORDER BY who"}


# lock: reads take row locks. atomic: the counter is not read first.
# unique: the server refuses two bookings of one hour.
VARIANTS = {"oncall": ["", "+lock"], "counter": ["", "+lock", "+atomic"],
            "transfer": ["", "+lock"], "booking": ["", "+lock", "+unique"]}


def program(kind, who, variant):
    """Three steps. A step takes what the transaction read so far and returns
    SQL, or None when the application decides not to write."""
    lk = " FOR UPDATE" if variant == "+lock" else ""
    me = {"A": "alice", "B": "bob"}[who]
    if kind == "oncall":
        return [lambda r: "SELECT name FROM t WHERE on_call = 1" + lk,
                lambda r: f"UPDATE t SET on_call = 0 WHERE name = '{me}'" if len(r[0]) >= 2 else None,
                "COMMIT"]
    if variant == "+atomic":
        return [lambda r: None, lambda r: "UPDATE t SET n = n + 1 WHERE id = 1", "COMMIT"]
    if kind == "counter":
        return [lambda r: "SELECT n FROM t WHERE id = 1" + lk,
                lambda r: f"UPDATE t SET n = {r[0][0][0] + 1} WHERE id = 1", "COMMIT"]
    if kind == "booking":
        i = {"A": 11, "B": 12}[who]
        return [lambda r: "SELECT id FROM t WHERE room = 1 AND hour = 9" + lk,
                lambda r: f"INSERT INTO t VALUES ({i}, 1, 9, '{me}')" if not r[0] else None,
                "COMMIT"]
    if who == "A":
        return [lambda r: "UPDATE t SET amount = amount - 40 WHERE id = 'a'",
                lambda r: "UPDATE t SET amount = amount + 40 WHERE id = 'b'", "COMMIT"]
    return [lambda r: "SELECT amount FROM t WHERE id = 'a'" + lk,
            lambda r: "SELECT amount FROM t WHERE id = 'b'" + lk, "COMMIT"]


class Pg:
    def __init__(self, dsn):
        self.dsn, self.admin = dsn, psycopg.connect(dsn, autocommit=True)
        self.version = "PostgreSQL " + self.admin.execute("SHOW server_version").fetchone()[0].split()[0]
    def connect(self):
        c = psycopg.connect(self.dsn, autocommit=True)
        c.execute("SET deadlock_timeout = '100ms'")
        return c, c.info.backend_pid
    def begin(self, c, level): c.execute("BEGIN ISOLATION LEVEL " + level)
    def waiting(self, pid):
        return bool(self.admin.execute("SELECT 1 FROM pg_locks WHERE pid = %s AND NOT granted", (pid,)).fetchall())
    def code(self, e): return e.sqlstate
    def run(self, c, sql):
        cur = c.execute(sql); return cur.fetchall() if cur.description else None
    def query(self, sql): return self.run(self.admin, sql)


class MySql:
    def __init__(self, sock):
        self.sock = sock
        self.admin = pymysql.connect(unix_socket=sock, user="root", autocommit=True)
        self.query("CREATE DATABASE IF NOT EXISTS orders_exp"); self.query("USE orders_exp")
        self.version = "MySQL " + self.query("SELECT version()")[0][0].split("-")[0]
    def connect(self):
        c = pymysql.connect(unix_socket=self.sock, user="root", database="orders_exp", autocommit=True)
        return c, c.thread_id()
    def begin(self, c, level):
        self.run(c, "SET TRANSACTION ISOLATION LEVEL " + level); self.run(c, "START TRANSACTION")
    def waiting(self, tid):
        return bool(self.query("SELECT 1 FROM performance_schema.data_lock_waits w JOIN performance_schema.threads h"
                               f" ON h.thread_id = w.requesting_thread_id WHERE h.processlist_id = {tid}"))
    def code(self, e): return str(e.args[0])
    def run(self, c, sql):
        with c.cursor() as cur:
            cur.execute(sql); return list(cur.fetchall()) if cur.description else None
    def query(self, sql): return self.run(self.admin, sql)


class Txn(threading.Thread):
    """One transaction on its own connection, fed through a queue."""
    def __init__(self, db, steps, level, log):
        super().__init__(daemon=True)
        self.db, self.steps, self.log = db, steps, log
        self.inbox, self.pending, self.dead, self.reads = queue.Queue(), 0, False, []
        self.conn, self.pid = db.connect()
        db.begin(self.conn, level)
    def run(self):
        while (i := self.inbox.get()) is not None:
            if self.dead:
                self.pending -= 1; continue
            step, rec = self.steps[i], self.log[(self.name, i)]
            try:
                sql = step if isinstance(step, str) else step(self.reads)
                rec["sql"] = sql
                out = self.db.run(self.conn, sql) if sql else None
                if out is not None:
                    self.reads.append(out); rec["rows"] = [r[0] for r in out]
            except (psycopg.Error, pymysql.Error) as e:
                rec["error"] = self.db.code(e); self.dead = True
                self.db.run(self.conn, "ROLLBACK")
            rec["done"] = next(self.log["clock"])
            self.pending -= 1


def settle(db, txns):
    """Return once every transaction is idle or waiting for a lock that an idle one holds."""
    while True:
        busy = [t for t in txns if t.pending]
        if not busy: return
        if len(busy) < len(txns) and all(db.waiting(t.pid) for t in busy): return
        time.sleep(0.002)


def replay(db, kind, variant, level, order):
    db.query("DROP TABLE IF EXISTS t")
    for s in SETUP[kind]:
        db.query(s.replace("CREATE INDEX", "CREATE UNIQUE INDEX") if variant == "+unique" else s)
    log = {"clock": itertools.count()}
    txns = {}
    for w in "AB":
        txns[w] = Txn(db, program(kind, w, variant), level, log); txns[w].name = w; txns[w].start()
    at, steps = {"A": 0, "B": 0}, []
    for w in order:
        i = at[w]; at[w] += 1
        rec = log[(w, i)] = {"who": w}
        steps.append(rec)
        txns[w].pending += 1; txns[w].inbox.put(i)
        settle(db, list(txns.values()))
        rec["sent"] = next(log["clock"])
        rec["waited"] = "done" not in rec and not txns[w].dead
    for t in txns.values(): t.inbox.put(None)
    for t in txns.values(): t.join(30); assert not t.is_alive(); t.conn.close()
    # A statement that waited: the place in the order of the step that let it go on.
    for s in steps:
        if s["waited"] and "done" in s:
            s["until"] = min(j for j, x in enumerate(steps) if x["sent"] > s["done"])
    for s in steps: s.pop("done", None); s.pop("sent")
    return {"steps": steps, "final": [list(r) for r in db.query(FINAL[kind])]}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--pg", required=True); ap.add_argument("--mysql", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    orders = sorted({"".join(p) for p in itertools.permutations("AAABBB")})
    dbs = {"pg": Pg(a.pg), "mysql": MySql(a.mysql)}
    out = {"versions": {k: d.version for k, d in dbs.items()}, "orders": orders, "runs": {}}
    for kind in SETUP:
        for variant in VARIANTS[kind]:
            for name, db in dbs.items():
                for level in LEVELS[name]:
                    key = f"{kind}{variant}/{name}/{level}"
                    out["runs"][key] = [replay(db, kind, variant, level, o) for o in orders]
                    print(key, flush=True)
    with open(a.out, "w") as f:  # one line per level, so a diff can be read
        f.write('{"versions": %s,\n"orders": %s,\n"runs": {\n' % (json.dumps(out["versions"]), json.dumps(orders)))
        f.write(",\n".join(f"{json.dumps(k)}: {json.dumps(v)}" for k, v in out["runs"].items()) + "}}\n")
