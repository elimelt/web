Sparse causal attention: what the drawing is made of

record.py loads the character model of the decoder-only transformers note (int8 weights, in that note's
experiments folder), runs 24 characters through it and records the queries and keys of layer 2, head 4.
It then replays the five rules on them and prints the note's own arithmetic.
  head.json   queries, keys, attention, SCFA's bucket and SparseK's score for each character
  masks.json  the scores each rule computes, one string of 0 and 1 per query; the figure's tests compare with it

What the replay leaves out: it is one small head and says nothing about quality. SCFA hashes one vector per
token, so the keys are hashed and a query takes the bucket of its own token. SparseK's scorer is the paper's
starting point before training, x W_Q W_K^T 1. MoA's span is made up. H2O keeps the 4 latest keys and the
4 with the most attention so far. Quest reads 2 pages of 4 keys.

Run: python3 record.py. Last run 29 December 2026, Python 3 and NumPy, no timings taken.
