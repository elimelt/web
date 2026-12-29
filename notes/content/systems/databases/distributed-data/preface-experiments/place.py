from random import choice, shuffle

def one_round(racks):
    """Threes, each from three racks."""
    shuffle(racks)
    for rack in racks:
        shuffle(rack)
    line = sum(racks, [])
    # A third of the line is longer
    # than any rack
    k = len(line) // 3
    a, b = line[:k], line[k:2*k]
    return list(zip(a, b, line[2*k:]))

racks = [[f"rack{r}/{m}" for m in range(40)]
         for r in range(75)]
groups = []
for _ in range(5):
    groups += one_round(racks)

def place():
    """Three machines for a new piece."""
    return choice(groups)

print(place())
