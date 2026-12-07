#!/bin/sh
# Reproduces every number in the note. Run from this directory with a Python
# 3.13 virtualenv holding gensim 4.4.0 and NumPy 2.5 (python3 -m venv venv &&
# venv/bin/pip install gensim==4.4.0); about 20 CPU minutes on two cores.
set -e
PY=${PY:-venv/bin/python}
D=${D:-data}
T=$($PY -c 'import gensim, os; print(os.path.join(os.path.dirname(gensim.__file__), "test", "test_data"))')

# 1. Seven corpora from nltk_data, from their home on GitHub.
mkdir -p "$D"
for c in brown gutenberg reuters abc movie_reviews webtext state_union; do
  curl -sSfL -o "$D/$c.zip" "https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/$c.zip"
  mkdir -p "$D/x_$c" && unzip -qo "$D/$c.zip" -d "$D/x_$c"
done
$PY -I prep.py "$D" "$D/corpus.txt"

# 2. The sweep (skip-gram and CBOW at window 5, skip-gram at windows 2 and 10, 3 seeds each).
PY=$PY sh sweep.sh "$D/corpus.txt" "$T" sweep.jsonl
$PY -I summarize.py sweep.jsonl summary.json

# 3. The figure's model: skip-gram, 32 dimensions, cut to 2,500 words.
$PY -I train.py "$D/corpus.txt" "$T" figure-model.jsonl 1 32 5 5 7 5 "$D/fig32.kv"
$PY -I export_figure.py "$D/fig32.kv" "$T/questions-words.txt" figure 2500 small man king woman
gzip -9 -n -f figure/vectors.bin

# 4. The minimal skip-gram in the note.
$PY -I toy_sgns.py
