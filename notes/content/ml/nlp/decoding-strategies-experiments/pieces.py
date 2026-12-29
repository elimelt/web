"""sentencepiece.model read with the tokenizers library instead of sentencepiece."""
import struct
from tokenizers import Tokenizer, decoders, models, normalizers, pre_tokenizers


def varint(b, i):
    x = shift = 0
    while True:
        x |= (b[i] & 127) << shift
        shift += 7; i += 1
        if b[i - 1] < 128:
            return x, i


def fields(b):
    """(number, value) of each field of a protocol buffer message."""
    i = 0
    while i < len(b):
        key, i = varint(b, i)
        kind = key & 7
        if kind == 0:
            v, i = varint(b, i)
        elif kind == 2:
            n, i = varint(b, i); v = b[i:i + n]; i += n
        else:
            n = {1: 8, 5: 4}[kind]; v = b[i:i + n]; i += n
        yield key >> 3, v


def load(path="data/sentencepiece.model"):
    vocab, unk, charsmap = [], 0, None
    for number, value in fields(open(path, "rb").read()):
        if number == 1:
            f = dict(fields(value))
            if f.get(3) == 2:
                unk = len(vocab)
            vocab.append((f[1].decode(), struct.unpack("<f", f.get(2, bytes(4)))[0]))
        elif number == 3:
            charsmap = dict(fields(value)).get(2)
    t = Tokenizer(models.Unigram(vocab, unk, False))
    steps = [normalizers.Precompiled(charsmap)] if charsmap else []
    t.normalizer = normalizers.Sequence(steps + [normalizers.Strip(), normalizers.Replace(" {2,}", " ")])
    t.pre_tokenizer = pre_tokenizers.Metaspace(replacement="▁", prepend_scheme="always")
    t.decoder = decoders.Metaspace()
    return t


def encode(t, text):
    return t.encode(text, add_special_tokens=False).tokens
