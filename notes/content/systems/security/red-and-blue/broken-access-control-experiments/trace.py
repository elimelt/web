"""The answers that the note and its figure show: three cases, each with a
rightful request and a borrowed one, before and after mending."""
import copy
import json

import first
import mended

CASES = {
    "invoice": [("s-71", "same-origin", "read invoices/1041"),
                ("s-20", "same-origin", "read invoices/1041")],
    "payout": [("s-71", "same-origin", "pay-into account-w2"),
               ("s-71", "cross-site", "pay-into account-x")],
    "logo": [("s-20", "same-origin", "add-logo logos.example/leaf"),
             ("s-20", "same-origin", "add-logo inside/keys")],
}

out = {}
for case, pair in CASES.items():
    for version, serve in ("first", first.serve), ("mended", mended.serve):
        lanes = []
        for session, origin, do in pair:
            before = copy.deepcopy(first.ROWS)
            status, body = serve({"session": session, "from": origin, "do": do})
            lanes.append({"who": first.SESSIONS[session], "from": origin,
                          "do": do, "status": status, "body": body})
            first.ROWS.clear()
            first.ROWS.update(before)
        out[f"{case}/{version}"] = lanes
print(json.dumps(out, indent=1))
