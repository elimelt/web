def pay(id, amount):
    if id not in disk:
        disk["ana"] -= amount
        disk[id] = disk["ana"]
    return disk[id]
