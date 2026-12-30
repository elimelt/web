"""Hobnail again. A handler gets the rows that the asker may touch
and one narrow way out, never ROWS or NEARBY themselves."""
from first import NEARBY, ROWS, SESSIONS

LOGO_HOSTS = {"logos.example"}


class Refused(Exception):
    """Carries the status and the words of the answer."""


class Mine:
    """The rows of one person. Every other row is missing."""

    def __init__(self, who):
        self.who = who

    def row(self, name):
        row = ROWS.get(name)
        if row is None or row["owner"] != self.who:
            raise Refused(404, "nothing here")
        return row


def fetch_logo(address):
    host = address.split("/")[0]
    if host not in LOGO_HOSTS:
        raise Refused(403, "logos don't come from there")
    return NEARBY.get(address, "no picture")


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
