"""Export document-view similarities for the CslsHubs figure.

Runs the link-discovery pipeline's first stages with the no-download baseline
configuration (configs/notes-baseline.yaml): the Markdown adapter, the
preprocessor's document view (one bounded unit per note) and the
character-n-gram hashing provider. Writes the cosine matrix between the
document-view vectors as its upper triangle (row by row, diagonal left out),
rounded to float16 and base64-encoded, with each note's id and title.

  cd notes/linkdiscovery
  uv run python ../content/ml/nlp/missing-link-discovery-csls-hubs/export.py \
      ../content/ml/nlp/missing-link-discovery-csls-hubs/csls-hubs.json

The artifact-store package is not needed for these stages and is stubbed, so
the script runs without it. CSLS itself is computed by
compare.py, and again by the figure's test, from this matrix with the generator's formula:
csls(a, b) = 2 cos(a, b) - r(a) - r(b), r(x) the mean cosine of x to its ten
nearest other notes.
"""
import base64
import dataclasses
import json
import sys
import types
from pathlib import Path

import numpy as np

for name in ("linkdiscovery.artifacts", "linkdiscovery.artifacts.cache", "linkdiscovery.artifacts.store"):
    mod = types.ModuleType(name)
    mod.GROUPS = ()
    for cls in ("ArtifactCache", "ArtifactStore", "CacheStats"):
        setattr(mod, cls, type(cls, (), {}))
    sys.modules[name] = mod

from linkdiscovery.config import load_config  # noqa: E402
from linkdiscovery.embed.providers.hashing import HashingProvider  # noqa: E402
from linkdiscovery.plugins import load_plugin  # noqa: E402
from linkdiscovery.preprocess import SimpleTokenCounter  # noqa: E402
from linkdiscovery.preprocess.preprocessor import DefaultPreprocessor  # noqa: E402


def main(out):
    config = load_config("configs/notes-baseline.yaml")
    # Notes now come as .md or .mdx; the configuration's default include
    # pattern matches only .md, so both are listed here.
    source = dataclasses.replace(config.source, options={**config.source.options, "include": ["**/*.md", "**/*.mdx"]})
    adapter = load_plugin(source.adapter)()
    corpus = adapter.load(source)
    parser = load_plugin(config.preprocess.parser)()
    pre = DefaultPreprocessor(parser, SimpleTokenCounter())
    processed = pre.process(corpus, config.preprocess)
    titles = {d.id: d.title for d in corpus.documents}
    ids, texts = [], []
    for doc in processed.documents:
        units = [u for u in doc.units if u.view == "document"]
        if not units:
            continue
        ids.append(doc.document_id)
        texts.append(units[0].text)
    provider = HashingProvider(config.embedding)
    X = provider.encode(texts, batch_size=64).astype(np.float64)
    X /= np.linalg.norm(X, axis=1, keepdims=True)
    S = (X @ X.T).astype(np.float16)
    upper = S[np.triu_indices(len(ids), 1)]  # row-major upper triangle, diagonal left out
    names = [titles.get(i) or i for i in ids]
    ids = [i[:-4] if i.endswith(".mdx") else i for i in ids]
    data = {
        "source": "linkdiscovery notes-baseline (hashing-ngram-v1, 512 dims), document view",
        "n": len(ids),
        "ids": ids,
        "titles": names,
        "upper": base64.b64encode(upper.astype("<f2").tobytes()).decode(),
    }
    Path(out).write_text(json.dumps(data, separators=(",", ":")))
    print(len(ids), "documents", file=sys.stderr)


if __name__ == "__main__":
    main(sys.argv[1])
