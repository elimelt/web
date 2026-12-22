"""Reference for schema-resolution.test.mjs: the real protobuf library.

Encodes the first PyPI record of encoding-bench with the v1 schema
(encoding-bench/schemas/record_v1.proto, built here as a descriptor), then
decodes those bytes with 200 randomly edited reader schemas (fields removed,
renamed, retagged, retyped, added) using Python protobuf, and records what
each read returned. Run:
  python3 schema-resolution.gen.py > schema-resolution.fixture.json
"""
import json, random, sys

from google.protobuf import descriptor_pb2, descriptor_pool, message_factory
from google.protobuf.message import DecodeError
import google.protobuf

F = descriptor_pb2.FieldDescriptorProto
PB_TYPE = {"string": F.TYPE_STRING, "opt_string": F.TYPE_STRING, "bytes": F.TYPE_BYTES,
           "int64": F.TYPE_INT64, "int32": F.TYPE_INT32, "bool": F.TYPE_BOOL}
V1 = [("name", 1, "string"), ("version", 2, "string"), ("filename", 3, "string"),
      ("packagetype", 4, "string"), ("python_version", 5, "string"),
      ("requires_python", 6, "opt_string"), ("size", 7, "int64"), ("upload_time", 8, "int64"),
      ("yanked", 9, "bool"), ("sha256", 10, "bytes")]
RECORD = dict(name="cryptography", version="0.1", filename="cryptography-0.1.tar.gz", packagetype="sdist",
              python_version="source", requires_python=None, size=13369774, upload_time=1389223059968124,
              yanked=False, sha256=bytes.fromhex("daabc24469daea5697f623dce531ab81c54476b8213af32431cb03330937bcfb"))
counter = [0]


def message_class(fields):
    counter[0] += 1
    fdp = descriptor_pb2.FileDescriptorProto(name=f"r{counter[0]}.proto", package=f"p{counter[0]}", syntax="proto3")
    msg = fdp.message_type.add(name="FileRecord")
    for name, tag, typ in fields:
        f = msg.field.add(name=name, number=tag, type=PB_TYPE[typ], label=F.LABEL_OPTIONAL)
        if typ == "opt_string":
            f.proto3_optional = True
            f.oneof_index = len(msg.oneof_decl)
            msg.oneof_decl.add(name=f"_{name}")
    pool = descriptor_pool.DescriptorPool()
    pool.Add(fdp)
    desc = pool.FindMessageTypeByName(f"p{counter[0]}.FileRecord")
    return message_factory.GetMessageClass(desc)


def encode():
    m = message_class(V1)()
    for name, _, typ in V1:
        v = RECORD[name]
        if v is not None:
            setattr(m, name, v)
    return m.SerializeToString()


def jsonable(v):
    if isinstance(v, bytes):
        return {"bytes": v.hex()}
    if isinstance(v, bool):
        return v
    if isinstance(v, int):
        return {"int": str(v)}
    return v


def random_reader(rng):
    fields = [list(f) for f in V1]
    for _ in range(rng.randint(1, 4)):
        op = rng.choice(["remove", "rename", "retag", "retype", "retype", "add"])
        if op == "remove" and len(fields) > 1:
            fields.pop(rng.randrange(len(fields)))
        elif op == "rename":
            f = rng.choice(fields)
            f[0] = f[0] + "_x" if not f[0].endswith("_x") else f[0][:-2]
        elif op == "retag":
            f = rng.choice(fields)
            used = {g[1] for g in fields}
            choices = [t for t in range(1, 14) if t not in used]
            if choices:
                f[1] = rng.choice(choices)
        elif op == "retype":
            rng.choice(fields)[2] = rng.choice(list(PB_TYPE))
        elif op == "add":
            used = {g[1] for g in fields}
            tag = rng.choice([t for t in range(1, 14) if t not in used])
            name = f"added_{tag}"
            if name not in {g[0] for g in fields}:
                fields.append([name, tag, rng.choice(list(PB_TYPE))])
    return [tuple(f) for f in fields]


def main():
    data = encode()
    rng = random.Random(4)
    cases = []
    for _ in range(200):
        reader = random_reader(rng)
        cls = message_class(reader)
        m = cls()
        try:
            m.ParseFromString(data)
            values = []
            for name, _, typ in reader:
                if typ == "opt_string":
                    values.append(getattr(m, name) if m.HasField(name) else None)
                else:
                    values.append(jsonable(getattr(m, name)))
            cases.append({"reader": reader, "error": None, "values": values})
        except DecodeError as e:
            cases.append({"reader": reader, "error": "DecodeError", "values": None})
    json.dump({"protobuf": google.protobuf.__version__, "v1_bytes": data.hex(), "cases": cases}, sys.stdout, separators=(",", ":"))


if __name__ == "__main__":
    main()
