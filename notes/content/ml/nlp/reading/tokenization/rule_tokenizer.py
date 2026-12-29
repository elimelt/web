"""A tokenizer written by hand, after the NLTK book, chapter 3."""
import re

pattern = r'''(?x)
  (?:[A-Z]\.)+        # U.S.A.
| \$?\d+(?:\.\d+)?%?  # $12.40, 82%
    (?!\w|-\w)        # skip 3-day
| \w+(?:-\w+)*        # words
| \.\.\.              # ellipsis
| [][.,;"'?():_`-]    # single marks
'''


def tokenize(text):
    return re.findall(pattern, text)


if __name__ == "__main__":
    text = ("That U.S.A. poster-print costs $12.40, 82% off, "
            "on a 3-day trip...")
    assert tokenize(text) == [
        "That", "U.S.A.", "poster-print", "costs", "$12.40",
        ",", "82%", "off", ",", "on", "a", "3-day", "trip", "..."]
    # The book lists words before prices, and `:-_` in its
    # last line is a range that leaves out the hyphen.
    book = r"""(?x)
      (?:[A-Z]\.)+
    | \w+(?:-\w+)*
    | \$?\d+(?:\.\d+)?%?
    | \.\.\.
    | [][.,;"'?():-_`]"""
    assert re.findall(book, "82% off - now") == ["82", "off", "now"]
    print("ok")
