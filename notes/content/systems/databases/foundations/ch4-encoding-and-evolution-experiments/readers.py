def varint(data):
    n = shift = 0
    while (byte := next(data)) > 127:
        n |= (byte & 127) << shift
        shift += 7
    return n | byte << shift


def take(data, length):
    return bytes([next(data) for _ in range(length)])


# schema: {3: ("version", str), 5: ("size", int), ...}
def read_protobuf(data, schema):
    data = iter(data)
    # Every field starts out as "", 0 or False.
    record = {n: kind() for n, kind in schema.values()}
    # The bytes say which field comes next.
    while key := next(data, 0):
        number, shape = key >> 3, key & 7
        value = varint(data)
        if shape == 2:
            value = take(data, value)
        if number in schema:
            name, kind = schema[number]
            if kind is str:
                value = value.decode()
            record[name] = value
    return record


# schema: [("version", str), ("size", int), ...]
def read_avro(data, schema):
    data = iter(data)
    record = {}
    # The schema says which field comes next.
    for name, kind in schema:
        if kind is bool:
            record[name] = next(data) == 1
            continue
        n = varint(data)
        n = n >> 1 ^ -(n & 1)
        value = take(data, n).decode() if kind is str else n
        record[name] = value
    return record
