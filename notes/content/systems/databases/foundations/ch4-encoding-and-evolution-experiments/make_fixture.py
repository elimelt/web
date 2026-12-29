"""What the real libraries (protobuf 7.36.1, fastavro 1.13.1) do with a small record after random schema edits.

python3 make_fixture.py > libraries.json     (seconds; no timing in it)

A schema is a list of [id, name, number, kind]. Version 1 is fixed; version 2 is
version 1 after a few random edits: delete, move, rename, renumber, add. A field
of version 1 has no default, an added one defaults to 0. For each version 2 the
new program reads an old record and the old program a new one, through
protobuf (upb), fastavro with the writer's schema and fastavro without it.
"""
import io, json, random
import fastavro
from google.protobuf import descriptor_pb2, descriptor_pool, message_factory

V1 = [["name", "name", 1, "string"], ["yanked", "yanked", 2, "bool"],
      ["version", "version", 3, "string"],
      ["python_version", "python_version", 4, "string"], ["size", "size", 5, "int64"]]
VALUES = {"name": "pip", "yanked": True, "version": "21.2",
          "python_version": "py3", "size": 1551108, "new1": 40000, "new2": 40000}
KIND = descriptor_pb2.FieldDescriptorProto
PROTO = {"string": KIND.TYPE_STRING, "bool": KIND.TYPE_BOOL, "int64": KIND.TYPE_INT64}
AVRO = {"string": "string", "bool": "boolean", "int64": "long"}
count = 0


def proto_class(schema):
    global count
    count += 1
    f = descriptor_pb2.FileDescriptorProto(name=f"s{count}.proto", package=f"s{count}", syntax="proto3")
    m = f.message_type.add(name="R")
    for _, name, number, kind in schema:
        m.field.add(name=name, json_name=f"j{number}", number=number, type=PROTO[kind], label=KIND.LABEL_OPTIONAL)
    pool = descriptor_pool.DescriptorPool()
    pool.Add(f)
    return message_factory.GetMessageClass(pool.FindMessageTypeByName(f"s{count}.R"))


def avro_schema(schema):
    fields = [{"name": n, "type": AVRO[k], **({"default": 0} if i.startswith("new") else {})} for i, n, _, k in schema]
    return fastavro.parse_schema({"type": "record", "name": "R", "fields": fields})


def written(schema):
    return {name: VALUES[i] for i, name, _, _ in schema}


def attempt(read):
    try:
        return {"values": read()}
    except Exception as e:  # noqa: BLE001 - the failure is the result
        return {"error": type(e).__name__}


def run(writer, reader):
    m = proto_class(writer)(**written(writer)).SerializeToString()
    w, r = avro_schema(writer), avro_schema(reader)
    buf = io.BytesIO()
    fastavro.schemaless_writer(buf, w, written(writer))
    a = buf.getvalue()

    def proto():
        got = proto_class(reader)()
        got.ParseFromString(m)
        return [getattr(got, n) for _, n, _, _ in reader]

    def avro(*schemas):
        got = fastavro.schemaless_reader(io.BytesIO(a), *schemas)
        return [got[n] for _, n, _, _ in reader]

    return {"proto": m.hex(), "avro": a.hex(), "readProto": attempt(proto),
            "readAvroKnown": attempt(lambda: avro(w, r)), "readAvroAlone": attempt(lambda: avro(r, None))}


def edit(rng):
    s = [list(f) for f in V1]
    for _ in range(rng.randint(1, 4)):
        op, i = rng.choice(["delete", "move", "rename", "renumber", "add"]), rng.randrange(len(s))
        if op == "delete" and len(s) > 1:
            del s[i]
        elif op == "move" and i:
            s[i - 1], s[i] = s[i], s[i - 1]
        elif op == "rename":
            s[i][1] = rng.choice(["name", "yanked", "version", "python_version", "size", "bytes"])
        elif op == "renumber":
            s[i][2] = rng.randint(1, 8)
        elif op == "add" and not any(f[0] == "new1" for f in s):
            s.insert(rng.randint(0, len(s)), ["new1", rng.choice(["downloads", "size", "version"]), rng.randint(1, 8), "int64"])
    return s


if __name__ == "__main__":
    rng, cases = random.Random(4), []
    while len(cases) < 400:
        v2 = edit(rng)
        if len({f[1] for f in v2}) < len(v2) or len({f[2] for f in v2}) < len(v2):
            continue
        cases.append({"v2": v2, "newReadsOld": run(V1, v2), "oldReadsNew": run(v2, V1)})
    print("[" + ",\n".join(json.dumps(c, separators=(",", ":")) for c in cases) + "]")
