"""readers.py against protobuf and fastavro: python3 test_readers.py

Random records of the note's five fields, read with the schema they were written
with and with schemas that lack, add, rename or renumber fields. It covers what
the page prints: strings, booleans and non-negative integers, field numbers
below 16, and no negative length (which a misread can produce and which
fastavro rejects).
"""
import io, json, random
import fastavro
from make_fixture import V1, avro_schema, edit, proto_class
from readers import read_avro, read_protobuf

TYPE = {"string": str, "bool": bool, "int64": int}


def value(rng, kind):
    if kind == "string":
        return "".join(rng.choices("abc.é0", k=rng.randint(0, 200 if rng.random() < .1 else 9)))
    return rng.random() < .5 if kind == "bool" else rng.randrange(2 ** rng.randint(1, 63))


rng, seen = random.Random(1), dict(proto=0, avro=0, misread_same=0, misread_error=0)
while seen["proto"] < 2000:
    reader = edit(rng) if rng.random() < .8 else V1
    if len({f[1] for f in reader}) < len(reader) or len({f[2] for f in reader}) < len(reader):
        continue
    record = {n: value(rng, k) for _, n, _, k in V1}

    data = proto_class(V1)(**record).SerializeToString()
    lib = proto_class(reader)()
    lib.ParseFromString(data)
    old_kind = {number: kind for _, _, number, kind in V1}
    # The listing doesn't check that a known number has the expected shape.
    if all(old_kind.get(num, k) == k for _, _, num, k in reader):
        got = read_protobuf(data, {num: (n, TYPE[k]) for _, n, num, k in reader})
        assert got == {n: getattr(lib, n) for _, n, _, _ in reader}, (reader, record)
        seen["proto"] += 1

    buf = io.BytesIO()
    fastavro.schemaless_writer(buf, avro_schema(V1), record)
    data = buf.getvalue()
    assert read_avro(data, [(n, TYPE[k]) for _, n, _, k in V1]) == record
    seen["avro"] += 1
    try:
        want = fastavro.schemaless_reader(io.BytesIO(data), avro_schema(reader), None)
    except Exception:  # noqa: BLE001
        seen["misread_error"] += 1
        continue
    got = read_avro(data, [(n, TYPE[k]) for _, n, _, k in reader])
    # fastavro takes any byte but 0 as true, the listing only 1.
    for _, n, _, k in reader:
        if k != "bool":
            assert got[n] == want[n], (reader, record)
    seen["misread_same"] += 1

# The example the page opens with.
old = dict(name="pip", yanked=True, version="21.2", python_version="py3", size=1551108)
data = bytes.fromhex("06706970 01 0832312e32 06707933 88acbd01")
schema = [("name", str), ("yanked", bool), ("version", str), ("python_version", str), ("size", int)]
assert read_avro(data, schema) == old
del schema[2]
assert read_avro(data, schema) == dict(name="pip", yanked=True, python_version="21.2", size=3)

# "The schema of our 18 bytes takes 216", as compact JSON.
fields = [{"name": n, "type": {str: "string", bool: "boolean", int: "long"}[k]} for n, k in schema[:2] + [("version", str)] + schema[2:]]
text = json.dumps({"type": "record", "name": "File", "fields": fields}, separators=(",", ":"))
assert (len(data), len(text)) == (18, 216)
print(seen)
