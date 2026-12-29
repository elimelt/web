def scramble(data, state):
    # state: the last 58 bits sent, newest first
    for bit in data:
        out = bit ^ state[38] ^ state[57]
        state = [out] + state[:57]
        yield out


def descramble(line, state):
    # state: the last 58 bits received, newest first
    for got in line:
        yield got ^ state[38] ^ state[57]
        state = [got] + state[:57]
