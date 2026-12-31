"""Prints the messages libpq exchanges with a PostgreSQL server for one query,
sent first with the value inside the text and then with a bound value.

Run: python3 pgtrace.py "host=/run/postgresql dbname=postgres" trace.txt
The server needs one harmless role: CREATE ROLE "O'Brien";
"""
import ctypes
import sys

SUPPRESS_TIMESTAMPS = 1  # PQTRACE_SUPPRESS_TIMESTAMPS in libpq-fe.h
CONNECTION_OK = 0

pq, c = ctypes.CDLL("libpq.so.5"), ctypes.CDLL(None)
pq.PQconnectdb.restype = pq.PQexec.restype = pq.PQexecParams.restype = c.fopen.restype = ctypes.c_void_p

conn = ctypes.c_void_p(pq.PQconnectdb(sys.argv[1].encode()))
assert pq.PQstatus(conn) == CONNECTION_OK
out = ctypes.c_void_p(c.fopen(sys.argv[2].encode(), b"w"))
pq.PQtrace(conn, out)
pq.PQsetTraceFlags(conn, SUPPRESS_TIMESTAMPS)

name = "O'Brien"
sql = "SELECT rolname FROM pg_roles WHERE rolname = "
pq.PQexec(conn, f"{sql}'{name}'".encode())
c.fputs(b"\n", out)
pq.PQexecParams(conn, f"{sql}$1".encode(), 1, None, (ctypes.c_char_p * 1)(name.encode()), None, None, 0)
c.fclose(out)
