"""Two people, every request: each one sent by its owner, by the other
person, by nobody, and once more from another site's page."""
import copy

import first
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
                may = who in right_for
                if do.split()[0] in CHANGES:
                    may = may and origin == "same-origin"
                before = copy.deepcopy(first.ROWS)
                status, body = serve({
                    "session": session, "from": origin, "do": do})
                touched = first.ROWS != before
                asked += 1
                if (status == 200) != may or (touched and not may):
                    wrong.append((who, origin, do, status, body))
                first.ROWS.clear()
                first.ROWS.update(before)
    return asked, wrong


def without(what):
    """mended.serve with one of its three checks taken out."""
    def serve(request):
        row, hosts, page = mended.Mine.row, mended.LOGO_HOSTS, request["from"]
        if what == "owner":
            mended.Mine.row = lambda mine, name: first.ROWS[name]
        if what == "page":
            page = "same-origin"
        if what == "place":
            mended.LOGO_HOSTS = {"logos.example", "inside"}
        try:
            return mended.serve(request | {"from": page})
        finally:
            mended.Mine.row, mended.LOGO_HOSTS = row, hosts
    return serve


if __name__ == "__main__":
    asked, wrong = wrong_answers(first.serve)
    print(f"first.py: {len(wrong)} wrong answers of {asked}")
    for who, origin, do, status, body in wrong:
        print(f"  {who:7}{origin:13}{do:29}{status}  {body}")
    print("mended.py: {1} wrong answers of {0}".format(
        *(len(x) if isinstance(x, list) else x
          for x in wrong_answers(mended.serve))))
    for what in "owner", "page", "place":
        asked, wrong = wrong_answers(without(what))
        print(f"mended.py without the {what} check: {len(wrong)}")
    # A new verb without a line in requests() must not go unnoticed.
    tried = {do.split()[0] for do, _ in requests()}
    assert tried == mended.LOOKS.keys() | mended.CHANGES.keys()
