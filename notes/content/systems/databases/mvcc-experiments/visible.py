from collections import namedtuple

Version = namedtuple("Version", "xmin xmax")  # xmax 0: not replaced
Snapshot = namedtuple("Snapshot", "xmin xmax xip")


def visible(row, snap, fate, me=None):
    """Does the snapshot show this version?

    fate: xid -> "committed", "aborted"
          or "in progress"
    me: the reader's own xid, if any
    """
    def done(xid):
        if xid == me:
            return True
        if xid >= snap.xmax or xid in snap.xip:
            return False
        return fate[xid] == "committed"

    if not done(row.xmin):
        return False
    return not (row.xmax and done(row.xmax))


def removable(row, horizon, fate):
    """May VACUUM take it? horizon: the oldest id still in use."""
    if fate[row.xmin] == "aborted":
        return True
    replaced = row.xmax and fate[row.xmax] == "committed"
    return bool(replaced and row.xmax < horizon)
