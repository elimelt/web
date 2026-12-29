def pay(id, who, amount):
    disk[who] -= amount
    return disk[who]
