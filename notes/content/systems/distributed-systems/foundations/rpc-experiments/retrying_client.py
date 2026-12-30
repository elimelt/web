from uuid import uuid4
from tiny_rpc import remote

pay = remote("pay")

def charge(who, amount):
    id = str(uuid4())
    for send in range(3):
        try:
            return pay(id, who, amount)
        except TimeoutError:
            pass
    raise TimeoutError
