"""The book's three jobs, small enough to read, and an engine to run them.

run() does what the shell script does, for any map and reduce functions:
map every record, send each pair to the partition its key hashes to, sort
every partition by key and then by value, and reduce one key at a time.
Hadoop sorts by key alone. There the 0 and 1 of the join would go into the key,
with a partitioner and a grouping that look at the user's id only.
"""
from itertools import groupby
from zlib import crc32

STOP = {"a", "and", "of", "on", "the", "to"}


def run(inputs, reducer, partitions=4):
    parts = [[] for _ in range(partitions)]
    for mapper, records in inputs:
        for record in records:
            for key, value in mapper(record):
                p = crc32(str(key).encode()) % partitions
                parts[p].append((key, value))
    for part in parts:
        for key, pairs in groupby(sorted(part), lambda kv: kv[0]):
            yield from reducer(key, (v for _, v in pairs))


# Two inputs, one sort
def map_user(user):
    yield user["id"], (0, user["born"])

def map_event(event):
    yield event["user"], (1, event["type"])

def reduce_join(user, values):
    born = None
    for tag, value in values:
        if tag == 0:
            born = value
        elif born is not None:
            yield user, born, value


# The same join with no shuffle
def join_in_map(events, users):
    born = {u["id"]: u["born"] for u in users}
    for e in events:
        if e["user"] in born:
            yield e["user"], born[e["user"]], e["type"]


# A search index
def map_document(doc):
    for word in set(doc["text"].lower().split()) - STOP:
        yield word, doc["id"]

def reduce_index(word, ids):
    yield word, sorted(ids)
