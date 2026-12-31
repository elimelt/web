from collections import Counter


def misra_gries(stream, k):
    table = {}
    for x in stream:
        if x in table:
            table[x] += 1
        elif len(table) < k:
            table[x] = 1
        else:
            # discard x, and one of each
            for y in list(table):
                table[y] -= 1
                if table[y] == 0:
                    del table[y]
    return table


def space_saving(stream, m):
    count, taken = {}, {}
    for x in stream:
        if x in count:
            count[x] += 1
        elif len(count) < m:
            count[x], taken[x] = 1, 0
        else:
            y = min(count, key=count.get)
            del taken[y]
            taken[x] = count.pop(y)
            count[x] = taken[x] + 1
    return count, taken


def merge(one, two, k):
    table = Counter(one) + Counter(two)
    # one of each letter goes, until k are left
    while len(table) > k:
        table -= Counter(list(table))
    return table
