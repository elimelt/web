"""Traces one function: how often is it called, and on how much?

With Python-Markdown 3.11.4, for the function in the note:

    from markdown.inlinepatterns import LinkInlineProcessor as Link
    scan = counted(Link._findBracketEnds, len)
    Link._findBracketEnds = staticmethod(scan)
    ...                           # run the program
    print(scan.calls, scan.work)  # scans, characters scanned
"""


def counted(function, size):
    def wrapper(*args):
        wrapper.calls += 1
        wrapper.work += size(*args)
        return function(*args)
    wrapper.calls = wrapper.work = 0
    return wrapper
