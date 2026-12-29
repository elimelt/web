"""readers.py against protobuf and fastavro: python3 test_readers.py

Random records of the note's five fields, read with the schema they were written
with and with schemas that lack, add, rename or renumber fields. It covers what
the page prints: strings, booleans and non-negative integers, unknown fields of
any type and number, and no negative length (which a misread can produce and
which fastavro rejects). The two schema files on the page are compiled and used.
"""
import importlib, io, json, pathlib, random, sys, tempfile
import fastavro
from grpc_tools import protoc
from google.protobuf import descriptor_pb2, descriptor_pool, message_factory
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
    got = read_protobuf(data, {num: (n, TYPE[k]) for _, n, num, k in reader})
    want = {n: getattr(lib, n) for _, n, _, _ in reader}
    # A number read as a boolean and back: equal, and of the same Python type.
    assert repr(got) == repr(want), (reader, record)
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

# Fields the reader doesn't know, in the other shapes and with a two-byte key.
K = descriptor_pb2.FieldDescriptorProto
f = descriptor_pb2.FileDescriptorProto(name="other.proto", syntax="proto3")
m = f.message_type.add(name="R")
for number, (name, kind) in {1: ("name", K.TYPE_STRING), 2: ("score", K.TYPE_DOUBLE), 3: ("ratio", K.TYPE_FLOAT),
                             5: ("size", K.TYPE_INT64), 16: ("stars", K.TYPE_INT64), 3000: ("digest", K.TYPE_BYTES)}.items():
    m.field.add(name=name, number=number, type=kind, label=K.LABEL_OPTIONAL)
pool = descriptor_pool.DescriptorPool()
pool.Add(f)
other = message_factory.GetMessageClass(pool.FindMessageTypeByName("R"))
data = other(name="pip", score=2.5, ratio=.5, size=1551108, stars=7, digest=b"\xff" * 200).SerializeToString()
assert read_protobuf(data, {1: ("name", str), 5: ("size", int)}) == dict(name="pip", size=1551108)

# The schema of the 18 bytes, as compact JSON.
fields = [{"name": n, "type": {str: "string", bool: "boolean", int: "long"}[k]} for n, k in schema[:2] + [("version", str)] + schema[2:]]
v1 = {"type": "record", "name": "File", "fields": fields}
data, text = bytes.fromhex("06706970 01 0832312e32 06707933 88acbd01"), json.dumps(v1, separators=(",", ":"))
assert (len(data), len(text)) == (18, 216)

# The two schema files: both read the old record, and fill in the new field.
here = pathlib.Path(__file__).parent
v2 = json.loads((here / "file.avsc").read_text())
want = dict(name="pip", yanked=True, size=1551108, downloads=0)
assert fastavro.schemaless_reader(io.BytesIO(data), v1, v2) == want | {"python": "py3"}
with tempfile.TemporaryDirectory() as out:
    compile = lambda name, folder: protoc.main(["", f"-I{folder}", f"--python_out={out}", name])
    assert compile("file.proto", here) == 0
    sys.path.insert(0, out)
    m = importlib.import_module("file_pb2").File()
    m.ParseFromString(proto_class(V1)(**old).SerializeToString())
    assert {k: getattr(m, k) for k in want} | {"python_version": m.python_version} == want | {"python_version": "py3"}
    # reserved: a field that takes the number or the name back isn't compiled.
    source = (here / "file.proto").read_text()
    for name, line in (("number", "int64 a = 3;"), ("name", "int64 version = 7;")):
        pathlib.Path(out, f"{name}.proto").write_text(source.replace("int64 downloads = 6;", line))
        assert compile(f"{name}.proto", out) != 0

# Renamed with a default: the old value is there, and the reader returns the default.
fields[4] = {"name": "size_bytes", "type": "long", "default": 0}
renamed = {"type": "record", "name": "File", "fields": fields}
assert fastavro.schemaless_reader(io.BytesIO(data), json.loads(text), renamed)["size_bytes"] == 0

# Wider is safe, narrower isn't: int32 written and read as int64 or long.
fields[4] = {"name": "size", "type": "int"}
buf = io.BytesIO()
fastavro.schemaless_writer(buf, {"type": "record", "name": "File", "fields": fields}, old)
assert fastavro.schemaless_reader(io.BytesIO(buf.getvalue()), {"type": "record", "name": "File", "fields": fields}, json.loads(text))["size"] == 1551108

# Text turned into a number: protobuf finds nothing it can use, Avro stops.
text, number = [["v", "v", 1, "string"]], [["v", "v", 1, "int64"]]
data = proto_class(text)(v="21").SerializeToString()
m = proto_class(number)()
m.ParseFromString(data)
assert m.v == 0 and read_protobuf(data, {1: ("v", int)}) == {"v": 0}
buf = io.BytesIO()
fastavro.schemaless_writer(buf, avro_schema(text), {"v": "21"})
try:
    fastavro.schemaless_reader(io.BytesIO(buf.getvalue()), avro_schema(text), avro_schema(number))
    raise AssertionError("read text as a number")
except fastavro.read.SchemaResolutionError:
    pass
print(seen)
