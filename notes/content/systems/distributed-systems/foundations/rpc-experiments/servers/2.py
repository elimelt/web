done = {}

def pay(id, amount):
    if id not in done:
        disk["ana"] -= amount
        done[id] = disk["ana"]
    return done[id]
