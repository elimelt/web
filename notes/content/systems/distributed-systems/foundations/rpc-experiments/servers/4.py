def pay(id, who, amount):
    if id not in disk:
        disk[id] = disk[who] - amount
        disk[who] -= amount
    return disk[id]
