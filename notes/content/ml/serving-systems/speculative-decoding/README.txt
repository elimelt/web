Code and results behind the note "Speculative Decoding in LLM Serving Systems".

Quick, no models needed (Python 3.13, numpy; run in this folder):
  check_round.py       one checking step, the listing in the note
  test_check_round.py  counts 30,000 three-word texts from made-up models against exact probabilities,
                       with the right rule and with the wrong one (a few minutes, one core)
  note_numbers.py      the speedup table and every other number the note computes from the two files below

The two trained models (about 1 h of training and 25 min of measuring on 4 CPU cores, December 2026,
Python 3.13.18, PyTorch 2.15, x86-64; run from notes/):
  train.py             python3 content/ml/serving-systems/speculative-decoding/train.py prepare --shakespeare <path>
                       then  train.py train target --steps 3500 --lr 1e-3  and  train.py train draft --steps 3500 --lr 2e-3
  gpt.py               the model, with a K,V cache that can be cut back to the last kept token
  measure.py           overlap, speed, cost per pass, the chi-square tests; writes the two files below
  results.json         its results
  trace.json           recorded rounds; the note's transcript is the "code" run. px is the draft's chance, qx the target's.

The figures' own models and tests are in src/figures/ml/serving-systems/speculative-decoding/ (npm test).
No GPU was used.
