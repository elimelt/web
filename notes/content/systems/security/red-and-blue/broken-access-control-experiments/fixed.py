"""The fixed Hobnail. A handler gets the rows of one user and
a fetch limited to logo hosts, both from gate.py."""
from first import SESSIONS
from gate import UserRows, Refused, fetch_logo


def read(rows, name):
    return rows.row(name)["text"]


def archive(rows, name):
    rows.row(name)["archived"] = True
    return f"{name} is archived"


def pay_into(rows, account):
    rows.row(f"accounts/{rows.who}")["text"] = account
    return f"{rows.who} is now paid into {account}"


def add_logo(rows, address):
    account = rows.row(f"accounts/{rows.who}")
    account["logo"] = fetch_logo(address)
    return "logo saved"


READS = {"read": read}
CHANGES = {
    "archive": archive,
    "pay-into": pay_into,
    "add-logo": add_logo,
}


def serve(request):
    who = SESSIONS.get(request["session"])
    if who is None:
        return 401, "sign in first"
    verb, _, rest = request["do"].partition(" ")
    if verb in CHANGES and request["from"] != "same-origin":
        return 403, "not sent by Hobnail's own page"
    handler = READS.get(verb) or CHANGES.get(verb)
    if handler is None:
        return 404, "not found"
    try:
        return 200, handler(UserRows(who), rest)
    except Refused as refused:
        return refused.args
