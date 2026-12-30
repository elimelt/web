"""Hobnail again. Its handlers never see everybody's rows:
they get one person's, and one narrow way out, from gate.py."""
from first import SESSIONS
from gate import Mine, Refused, fetch_logo


def read(mine, name):
    return mine.row(name)["text"]


def archive(mine, name):
    mine.row(name)["archived"] = True
    return f"{name} is archived"


def pay_into(mine, account):
    mine.row(f"accounts/{mine.who}")["text"] = account
    return f"{mine.who} is now paid into {account}"


def add_logo(mine, address):
    account = mine.row(f"accounts/{mine.who}")
    account["logo"] = fetch_logo(address)
    return "logo saved"


LOOKS = {"read": read}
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
    handler = LOOKS.get(verb) or CHANGES.get(verb)
    if handler is None:
        return 404, "nothing here"
    try:
        return 200, handler(Mine(who), rest)
    except Refused as refused:
        return refused.args
