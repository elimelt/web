"""An edge server without the network:
what it keeps, and for whom."""

from collections import namedtuple

Request = namedtuple(
    "Request", "host path headers")
Reply = namedtuple(
    "Reply", "headers body")


def lifetime(reply):
    """Seconds an edge may reuse this."""
    rules = {}
    line = reply.headers.get(
        "cache-control", "")
    for rule in line.lower().split(","):
        rule = rule.strip()
        name, _, arg = rule.partition("=")
        rules[name] = arg
    never = {"private", "no-store",
             "no-cache"}
    if rules.keys() & never:
        return 0
    return int(rules.get("s-maxage")
               or rules.get("max-age")
               or 0)


class Edge:
    def __init__(self, ask_origin, now):
        self.ask_origin = ask_origin
        self.now = now
        self.copies = {}

    def get(self, request):
        key = (request.host, request.path)
        if key in self.copies:
            reply, came = self.copies[key]
            age = int(self.now() - came)
            if age < lifetime(reply):
                headers = {
                    **reply.headers,
                    "age": str(age)}
                return Reply(headers,
                             reply.body)
        reply = self.ask_origin(request)
        if lifetime(reply) > 0:
            headers = reply.headers
            age = headers.get("age", 0)
            came = self.now() - int(age)
            self.copies[key] = reply, came
        return reply

    def purge(self, host, path):
        key = (host, path)
        self.copies.pop(key, None)
