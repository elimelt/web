def pay(id, amount):
    if id not in disk:
        disk[id] = disk["ana"] - amount
        disk["ana"] -= amount
    return disk[id]
