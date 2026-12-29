class Locks:
    """Strict two-phase locking."""

    def __init__(self):
        self.held = {}   # item -> {who: mode}
        self.waits = {}  # who -> the holders in the way

    def acquire(self, who, item, mode):
        holders = self.held.setdefault(item, {})
        in_the_way = {w for w, m in holders.items()
                      if w != who and "write" in (m, mode)}
        if in_the_way:
            self.waits[who] = in_the_way
            circle = self.circle(who)
            return "deadlock" if circle else "wait"
        self.waits.pop(who, None)
        if holders.get(who) != "write":
            holders[who] = mode
        return "granted"

    def circle(self, who):
        seen, todo = set(), [who]
        while todo:
            for w in self.waits.get(todo.pop(), ()):
                if w == who:
                    return True
                if w not in seen:
                    seen.add(w)
                    todo.append(w)
        return False

    def finish(self, who):
        """At commit or rollback, and never before."""
        self.waits.pop(who, None)
        for holders in self.held.values():
            holders.pop(who, None)
