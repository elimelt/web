def insert(root, start, length, hop):
    node = root
    for row in range(length):
        half = start >> (31 - row) & 1
        node = node.setdefault(half, {})
    node["hop"] = hop


def walk(root, addr):
    node, best = root, root.get("hop")
    for row in range(32):
        node = node.get(addr >> (31 - row) & 1)
        if node is None:
            break
        best = node.get("hop", best)
    return best


def paint(routes):
    cells = [None] * 2**24
    # Widest first, so narrower routes land on top.
    for start, length, hop in sorted(routes, key=lambda r: r[1]):
        size, i, j = 2 ** (32 - length), start >> 8, start & 255
        if size >= 256:
            cells[i : i + size // 256] = [hop] * (size // 256)
        else:
            if not isinstance(cells[i], list):
                cells[i] = [cells[i]] * 256
            cells[i][j : j + size] = [hop] * size
    return cells


def read(cells, addr):
    cell = cells[addr >> 8]
    return cell[addr & 255] if isinstance(cell, list) else cell
