def pay(id, who, amount):
    if id not in disk:
        disk[who] -= amount
        disk[id] = disk[who]
    return disk[id]
