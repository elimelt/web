import random
import time
from psycopg import errors

AGAIN = (errors.SerializationFailure,
         errors.DeadlockDetected)
LEVEL = "ISOLATION LEVEL SERIALIZABLE"

def serializable(conn, work, tries=20):
    # conn was opened with autocommit=True
    for attempt in range(tries):
        try:
            with conn.transaction():
                conn.execute(f"SET TRANSACTION {LEVEL}")
                return work(conn)
        except AGAIN:
            longest = 0.002 * 2 ** min(attempt, 6)
            time.sleep(random.uniform(0, longest))
    raise RuntimeError(f"gave up after {tries} tries")

def go_off_call(conn, name):
    on_call = conn.execute("SELECT name FROM doctors "
                           "WHERE on_call").fetchall()
    if len(on_call) >= 2:
        conn.execute("UPDATE doctors SET on_call = false "
                     "WHERE name = %s", (name,))
        return True
    return False
