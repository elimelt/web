"""The only file of the mended Hobnail that touches ROWS and
NEARBY. Whoever wants something from them has to come here."""
from first import NEARBY, ROWS

LOGO_HOSTS = {"logos.example"}


class Refused(Exception):
    """Carries the status and the words of the answer."""


class Mine:
    """One person's rows, and no others."""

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
