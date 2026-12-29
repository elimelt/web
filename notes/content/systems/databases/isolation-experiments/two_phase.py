class Locks:
    """Two-phase locking, with every lock kept to the end."""

    def __init__(self):
        self.held = {}   # item -> {who: mode}
        self.waits = {}  # who -> the holders in the way

    def acquire(self, who, item, mode):
        """After "wait", ask again when somebody finishes.
        After "deadlock", roll back and finish."""
        holders = self.held.setdefault(item, {})
        in_the_way = {w for w, m in holders.items()
                      if w != who and "write" in (m, mode)}
        if in_the_way:
            self.waits[who] = in_the_way
            circle = self.leads_back(who)
            return "deadlock" if circle else "wait"
        self.waits.pop(who, None)
        if holders.get(who) != "write":
            holders[who] = mode
        return "granted"

    def finish(self, who):
        """At commit or rollback, and never before."""
        self.waits.pop(who, None)
        for others in self.waits.values():
            others.discard(who)
        for holders in self.held.values():
            holders.pop(who, None)

    # leads_back (a graph search) is in the full file
    def leads_back(self, who):
        """Do the waits lead from who back to who?"""
        seen, todo = set(), [who]
        while todo:
            for w in self.waits.get(todo.pop(), ()):
                if w == who:
                    return True
                if w not in seen:
                    seen.add(w)
                    todo.append(w)
        return False
