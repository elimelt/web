"""The only file of the fixed Hobnail that uses ROWS and NEARBY.
Handlers reach both only through the functions defined here."""
from first import NEARBY, ROWS

LOGO_HOSTS = {"logos.example"}


class Refused(Exception):
    """Carries the status and the text of the answer."""


class UserRows:
    """Access to the rows of one user."""

    def __init__(self, who):
        self.who = who

    def row(self, name):
        row = ROWS.get(name)
        if row is None or row["owner"] != self.who:
            raise Refused(404, "not found")
        return row


def fetch_logo(address):
    host = address.split("/")[0]
    if host not in LOGO_HOSTS:
        raise Refused(403, "host is not on the logo list")
    return NEARBY.get(address, "no picture")
