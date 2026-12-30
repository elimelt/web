"""What each version leaves in a log. Forty made-up people open their own
three invoices a few times; one of them also counts through the numbers."""
import random

import first
import mended

random.seed(8)
people = [f"p{i:02}" for i in range(40)]
first.ROWS.clear()
first.SESSIONS.clear()
number = 2000
for who in people * 3:
    first.ROWS[f"invoices/{number}"] = {"owner": who, "text": "-"}
    number += 1
first.SESSIONS.update({f"s-{who}": who for who in people})

calls = []
for who in people:
    own = [n for n, row in first.ROWS.items() if row["owner"] == who]
    calls += [(who, random.choice(own)) for _ in range(random.randint(2, 9))]
random.shuffle(calls)
start = len(calls) // 2
calls[start:start] = [("p17", f"invoices/{n}") for n in range(2000, 2060)]

for version, serve in ("first", first.serve), ("mended", mended.serve):
    log = []
    for who, name in calls:
        status, _ = serve({"session": f"s-{who}", "from": "same-origin",
                           "do": f"read {name}"})
        log.append((who, name, first.ROWS[name]["owner"], status))
    print(f"{version}.py")
    for who, name, owner, status in log[start + 10:start + 14]:
        print(f"  who={who} read={name} owner={owner} status={status}")
    owners = {p: len({o for w, _, o, s in log if w == p and s == 200})
              for p in people}
    refused = {p: sum(w == p and s != 200 for w, _, _, s in log) for p in people}
    rest = [p for p in people if p != "p17"]
    print(f"  p17: distinct owners {owners['p17']}, {refused['p17']} refused")
    print(f"  the other 39: distinct owners {max(owners[p] for p in rest)} "
          f"each at most, {sum(refused[p] for p in rest)} refused")
