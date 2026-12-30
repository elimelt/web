def pay(id, who, amount):
    with disk.transaction():
        if id not in disk:
            disk[who] -= amount
            disk[id] = disk[who]
    return disk[id]
