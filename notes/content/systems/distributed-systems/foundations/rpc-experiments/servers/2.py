done = {}

def pay(id, who, amount):
    if id not in done:
        disk[who] -= amount
        done[id] = disk[who]
    return done[id]
