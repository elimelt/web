"""Send every request as each user and without a session, from
Hobnail's own page and from another site's page."""
import copy
from pathlib import Path

import first
import gate
import fixed

SESSION = {who: s for s, who in first.SESSIONS.items()} | {"nobody": None}
CHANGES = {"archive", "pay-into", "add-logo"}


def requests():
    """Every request, and the users allowed to make it."""
    for name, row in list(first.ROWS.items()):
        yield f"read {name}", {row["owner"]}
        yield f"archive {name}", {row["owner"]}
    yield "pay-into account-new", {"wren", "odile"}
    yield "add-logo logos.example/leaf", {"wren", "odile"}
    yield "add-logo inside/keys", set()


def wrong_answers(serve):
    asked, wrong = 0, []
    for do, allowed in requests():
        for who, session in SESSION.items():
            for origin in "same-origin", "cross-site":
                before = copy.deepcopy(first.ROWS)
                status, body = serve({
                    "session": session, "from": origin, "do": do})
                touched = first.ROWS != before
                # `touched` finds a change by a verb missing from CHANGES.
                change = touched or do.split()[0] in CHANGES
                may = who in allowed and (
                    origin == "same-origin" or not change)
                asked += 1
                if (status == 200) != may or (touched and not may):
                    wrong.append((who, origin, do, status, body))
                first.ROWS.clear()
                first.ROWS.update(before)
    return asked, wrong


def without(what):
    """fixed.serve with one of its three checks removed."""
    def serve(request):
        row, hosts, page = gate.UserRows.row, gate.LOGO_HOSTS, request["from"]
        if what == "owner":
            gate.UserRows.row = lambda rows, name: first.ROWS[name]
        if what == "page":
            page = "same-origin"
        if what == "place":
            gate.LOGO_HOSTS = {"logos.example", "inside"}
        try:
            return fixed.serve(request | {"from": page})
        finally:
            gate.UserRows.row, gate.LOGO_HOSTS = row, hosts
    return serve


if __name__ == "__main__":
    asked, at_first = wrong_answers(first.serve)
    print(f"first.py: {len(at_first)} wrong answers of {asked}")
    for who, origin, do, status, body in at_first:
        print(f"  {who:7}{origin:13}{do:29}{status}  {body}")
    asked, wrong = wrong_answers(fixed.serve)
    print(f"fixed.py: {len(wrong)} wrong answers of {asked}")
    single = set()
    for what in "owner", "page", "place":
        asked, wrong = wrong_answers(without(what))
        print(f"fixed.py without the {what} check: {len(wrong)}")
        single |= {w[:3] for w in wrong}
    both = [w for w in at_first if w[:3] not in single]
    print(f"failing two checks: {len(both)}")

    # Fail if a verb of the service is missing from requests().
    tried = {do.split()[0] for do, _ in requests()}
    assert tried == fixed.READS.keys() | fixed.CHANGES.keys()
    # Fail if the handlers use the rows or the fetch directly.
    handlers = Path(fixed.__file__).read_text()
    assert "ROWS" not in handlers and "NEARBY" not in handlers

    # File a changing verb under READS and check that the test finds it.
    fixed.READS["archive"] = fixed.CHANGES.pop("archive")
    CHANGES.remove("archive")
    asked, wrong = wrong_answers(fixed.serve)
    print(f"fixed.py with archive listed as a read: {len(wrong)}")
