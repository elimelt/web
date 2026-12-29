"""Replicated data types as sets of facts: the code printed in the note."""

def merge(mine, theirs):
    return mine | theirs

def new_name(facts, who):
    # One higher than any name heard of so far, then who.
    return max((f[1][0] for f in facts), default=0) + 1, who

def add(facts, who, item):
    return facts | {("add", new_name(facts, who), item)}

def standing(facts):
    gone = {f[2] for f in facts if f[0] == "cancel"}
    return {(f[1], f[2]) for f in facts
            if f[0] == "add" and f[1] not in gone}

def remove(facts, who, item):
    seen = {name for name, i in standing(facts) if i == item}
    name = new_name(facts, who)
    return facts | {("cancel", name, old) for old in seen}

def type_after(facts, who, left, char):
    return facts | {("typed", new_name(facts, who), left, char)}

def delete(facts, who, name):
    return facts | {("deleted", new_name(facts, who), name)}

def characters(facts):
    gone = {f[2] for f in facts if f[0] == "deleted"}
    typed = sorted(f[1:] for f in facts if f[0] == "typed")
    # Start with what was typed at the very beginning.
    todo = [t for t in typed if t[1] is None]
    shown = []
    while todo:
        name, _, char = todo.pop()  # highest name first
        if name not in gone:
            shown.append((name, char))
        # Then whatever was typed right after it.
        todo += [t for t in typed if t[1] == name]
    return shown

def text(facts):
    return "".join(char for _, char in characters(facts))
