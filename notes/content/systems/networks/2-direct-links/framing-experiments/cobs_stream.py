def encode(message):
    out = bytearray()
    for run in message.split(b"\0"):
        while len(run) >= 254:
            out += b"\xff" + run[:254]
            run = run[254:]
        out += bytes([len(run) + 1]) + run
    return bytes(out) + b"\0"


def decode(frame):
    out, i = bytearray(), 0
    while i < len(frame):
        n = frame[i]
        if i + n > len(frame):
            return None  # points outside: damaged
        out += frame[i + 1 : i + n]
        i += n
        # 255 marks a cut in a long run, not a zero
        if n < 255 and i < len(frame):
            out.append(0)
    return bytes(out)


def receive(stream):
    frames = stream.split(b"\0")
    return [decode(f) for f in frames if f]
