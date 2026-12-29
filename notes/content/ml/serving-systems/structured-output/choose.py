"""Pick from a closed list with exactly the model's own preferences."""


def choose(next_probs, prompt, options, encode, ends):
    """Share of each option, given that it is one of them.

    next_probs(tokens): the model's next-token probabilities.
    encode(option): its tokens, as they follow the prompt.
    ends: ids of the tokens that can only follow a whole word.
    """
    tree = {}
    for option in options:
        node = tree
        for token in encode(option):
            node = node.setdefault(token, {})
        node["whole"] = option

    p = {}

    def walk(node, tokens, reached):
        probs = next_probs(tokens)
        for token, child in node.items():
            if token == "whole":
                p[child] = reached * probs[ends].sum()
            else:
                walk(child, tokens + [token],
                     reached * probs[token])

    walk(tree, prompt, 1.0)
    total = sum(p.values())
    return {option: p[option] / total for option in options}
