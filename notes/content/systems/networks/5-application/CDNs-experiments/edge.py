"""An edge server without the network: what it keeps, and for whom."""

from collections import namedtuple

Request = namedtuple("Request", "host path headers")
Reply = namedtuple("Reply", "headers body")


def lifetime(reply):
    """For how many seconds an edge may reuse this."""
    rules = {}
    line = reply.headers.get("cache-control", "")
    for rule in line.lower().split(","):
        name, _, value = rule.strip().partition("=")
        rules[name] = value
    if rules.keys() & {"private", "no-store", "no-cache"}:
        return 0
    return int(rules.get("s-maxage")
               or rules.get("max-age") or 0)


class Edge:
    def __init__(self, ask_origin, now):
        self.ask_origin = ask_origin
        self.now = now
        self.copies = {}

    def get(self, request):
        name = (request.host, request.path)
        if name in self.copies:
            reply, came = self.copies[name]
            age = int(self.now() - came)
            if age < lifetime(reply):
                headers = {**reply.headers, "age": str(age)}
                return Reply(headers, reply.body)
        reply = self.ask_origin(request)
        if lifetime(reply) > 0:
            age = int(reply.headers.get("age", 0))
            self.copies[name] = reply, self.now() - age
        return reply

    def purge(self, host, path):
        self.copies.pop((host, path), None)
