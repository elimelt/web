def pay(id, amount):
    with disk.transaction():
        if id not in disk:
            disk["ana"] -= amount
            disk[id] = disk["ana"]
    return disk[id]
