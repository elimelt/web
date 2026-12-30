"""The bird counter: one number per phone, printed in the note."""

def saw_one(counts, who):
    return counts | {who: counts.get(who, 0) + 1}

def merge(mine, theirs):
    return {who: max(mine.get(who, 0), theirs.get(who, 0))
            for who in mine | theirs}

def total(counts):
    return sum(counts.values())
