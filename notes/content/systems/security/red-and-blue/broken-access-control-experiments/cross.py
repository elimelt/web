"""Two people, every request: each one sent by its owner, by the other
person, by nobody, and once more from another site's page."""
import copy
from pathlib import Path

import first
import gate
import mended

SESSION = {who: s for s, who in first.SESSIONS.items()} | {"nobody": None}
CHANGES = {"archive", "pay-into", "add-logo"}


def requests():
    """Every request, and the people it is right for."""
    for name, row in list(first.ROWS.items()):
        yield f"read {name}", {row["owner"]}
        yield f"archive {name}", {row["owner"]}
    yield "pay-into account-new", {"wren", "odile"}
    yield "add-logo logos.example/leaf", {"wren", "odile"}
    yield "add-logo inside/keys", set()


def wrong_answers(serve):
    asked, wrong = 0, []
    for do, right_for in requests():
        for who, session in SESSION.items():
            for origin in "same-origin", "cross-site":
                before = copy.deepcopy(first.ROWS)
                status, body = serve({
                    "session": session, "from": origin, "do": do})
                touched = first.ROWS != before
                # `touched` finds a change that CHANGES doesn't know of.
                change = touched or do.split()[0] in CHANGES
                may = who in right_for and (
                    origin == "same-origin" or not change)
                asked += 1
                if (status == 200) != may or (touched and not may):
                    wrong.append((who, origin, do, status, body))
                first.ROWS.clear()
                first.ROWS.update(before)
    return asked, wrong


def without(what):
    """mended.serve with one of its three checks taken out."""
    def serve(request):
        row, hosts, page = gate.Mine.row, gate.LOGO_HOSTS, request["from"]
        if what == "owner":
            gate.Mine.row = lambda mine, name: first.ROWS[name]
        if what == "page":
            page = "same-origin"
        if what == "place":
            gate.LOGO_HOSTS = {"logos.example", "inside"}
        try:
            return mended.serve(request | {"from": page})
        finally:
            gate.Mine.row, gate.LOGO_HOSTS = row, hosts
    return serve


if __name__ == "__main__":
    asked, at_first = wrong_answers(first.serve)
    print(f"first.py: {len(at_first)} wrong answers of {asked}")
    for who, origin, do, status, body in at_first:
        print(f"  {who:7}{origin:13}{do:29}{status}  {body}")
    asked, wrong = wrong_answers(mended.serve)
    print(f"mended.py: {len(wrong)} wrong answers of {asked}")
    single = set()
    for what in "owner", "page", "place":
        asked, wrong = wrong_answers(without(what))
        print(f"mended.py without the {what} check: {len(wrong)}")
        single |= {w[:3] for w in wrong}
    both = [w for w in at_first if w[:3] not in single]
    print(f"stopped by two checks at once: {len(both)}")

    # A new verb without a line in requests() must not go unnoticed.
    tried = {do.split()[0] for do, _ in requests()}
    assert tried == mended.LOOKS.keys() | mended.CHANGES.keys()
    # The handlers must not get at everybody's rows, or fetch by themselves.
    handlers = Path(mended.__file__).read_text()
    assert "ROWS" not in handlers and "NEARBY" not in handlers

    # Would the test notice a change that everybody took for a look?
    mended.LOOKS["archive"] = mended.CHANGES.pop("archive")
    CHANGES.remove("archive")
    asked, wrong = wrong_answers(mended.serve)
    print(f"mended.py with archive listed as a look: {len(wrong)}")
