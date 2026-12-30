"""The alarm rules. Each reads the log and gives back the lines at which it rings."""
from collections import defaultdict, deque


def in_a_minute(log, events, amount, limit):
    """Lines at which one person's total for the last minute reaches the limit."""
    recent = defaultdict(deque)
    for line in log:
        if line["event"] in events:
            mine = recent[line["who"]]
            mine.append(line)
            while (line["at"] - mine[0]["at"]).total_seconds() > 60:
                mine.popleft()
            if sum(amount(x) for x in mine) >= limit:
                mine.clear()
                yield line


def guessing(log):
    return in_a_minute(log, {"wrong password"}, lambda x: 1, 10)


def big_file(log):
    return (x for x in log if x["event"] == "read" and x["bytes"] >= 20e6)


# Added after the first run.
def much_copied(log):
    return in_a_minute(log, {"read"}, lambda x: x["bytes"], 20e6)


def decoy(log):
    return (x for x in log if x.get("file") == "old-passwords.txt")


def new_hour(log):
    hours = defaultdict(set)
    for line in log:
        if line["event"] == "login":
            known, hour = hours[line["who"]], line["at"].hour
            if known and hour not in known:
                yield line
            known.add(hour)


def settings(log):
    return (x for x in log if x["event"] == "settings changed")


def call_refused(log):
    return (x for x in log if x["event"] == "call refused")


# Changed after the second run.
def guessing_held(log):
    return in_a_minute(log, {"wrong password", "held"}, lambda x: 1, 10)


FIRST = [guessing, big_file]
SECOND = [guessing, much_copied, decoy, new_hour, settings, call_refused]
THIRD = [guessing_held, *SECOND[1:]]
