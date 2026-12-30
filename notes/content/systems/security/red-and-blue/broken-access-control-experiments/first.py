"""Hobnail, a toy service that stores notes and invoices. It has no
network: a request is a dict, and NEARBY holds what a fetch returns."""

SESSIONS = {"s-71": "wren", "s-20": "odile"}
ROWS = {
    "invoices/1041": {"owner": "wren", "text": "roof repair, 2,300"},
    "invoices/1042": {"owner": "odile", "text": "piano tuning, 90"},
    "notes/7": {"owner": "wren", "text": "they pay late"},
    "notes/8": {"owner": "odile", "text": "bring the fork"},
    "accounts/wren": {"owner": "wren", "text": "account-w"},
    "accounts/odile": {"owner": "odile", "text": "account-o"},
}
# The addresses that Hobnail's machine can reach. The key service
# answers any caller inside the network, and Hobnail is inside.
NEARBY = {
    "logos.example/leaf": "a small picture",
    "inside/keys": "the key to every invoice",
}


def serve(request):
    who = SESSIONS.get(request["session"])
    if who is None:
        return 401, "sign in first"
    match request["do"].split():
        case ["read", name] if name in ROWS:
            return 200, ROWS[name]["text"]
        case ["archive", name] if name in ROWS:
            ROWS[name]["archived"] = True
            return 200, f"{name} is archived"
        case ["pay-into", account]:
            ROWS[f"accounts/{who}"]["text"] = account
            return 200, f"{who} is now paid into {account}"
        case ["add-logo", address] if address in NEARBY:
            return 200, NEARBY[address]
    return 404, "not found"
