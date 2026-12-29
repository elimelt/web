def save_to_disk(server):
    """Returns once the write is on disk (fsync)."""

class Server:
    promised = 0
    accepted = (0, None)

    def prepare(self, ballot):
        if ballot <= self.promised:
            return None
        self.promised = ballot
        save_to_disk(self)
        return self.accepted

    def accept(self, ballot, value):
        if ballot < self.promised:
            return None
        self.promised = ballot
        self.accepted = (ballot, value)
        save_to_disk(self)
        return True

def pick(promises, mine):
    # (ballot, value) pairs: the highest ballot wins
    ballot, value = max(promises)
    return value if ballot > 0 else mine

def run_ballot(ballot, mine, servers):
    majority = len(servers) // 2 + 1
    replies = [s.prepare(ballot) for s in servers]
    promises = [r for r in replies if r is not None]
    if len(promises) < majority:
        return None
    value = pick(promises, mine)
    votes = [s.accept(ballot, value) for s in servers]
    return value if votes.count(True) >= majority else None
