from collections import deque


def varint(data):
    n = shift = 0
    while (byte := data.popleft()) > 127:
        n |= (byte & 127) << shift
        shift += 7
    return n | byte << shift


def take(data, count):
    return bytes([data.popleft() for _ in range(count)])


SHAPE = {bool: 0, int: 0, str: 2}


# schema: {3: ("version", str), 5: ("size", int), ...}
def read_protobuf(data, schema):
    data = deque(data)
    # Every field starts out as "", 0 or False.
    record = {n: kind() for n, kind in schema.values()}
    while data:
        # The bytes say which field comes next.
        key = varint(data)
        number, shape = key >> 3, key & 7
        if shape == 0:
            value = varint(data)
        elif shape == 2:
            value = take(data, varint(data))
        else:
            # A double is shape 1, a float is shape 5.
            value = take(data, {1: 8, 5: 4}[shape])
        name, kind = schema.get(number, (None, None))
        if SHAPE.get(kind) == shape:
            if kind is str:
                value = value.decode()
            record[name] = kind(value)
    return record


# schema: [("version", str), ("size", int), ...]
def read_avro(data, schema):
    data = deque(data)
    record = {}
    # The schema says which field comes next.
    for name, kind in schema:
        if kind is bool:
            record[name] = data.popleft() == 1
            continue
        n = varint(data)
        # 0, 1, 2, 3, 4 stand for 0, -1, 1, -2, 2.
        n = -(n + 1) // 2 if n % 2 else n // 2
        value = take(data, n).decode() if kind is str else n
        record[name] = value
    return record
