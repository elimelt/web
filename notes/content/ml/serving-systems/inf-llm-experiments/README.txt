# InfLLM: the note's arithmetic

- `infinitebench.json`: rows of Table 1 of the paper (arXiv 2402.04617v2), and Llama-1M's of Table 2, typed in. The figure draws those of Table 1.
- `arithmetic.py`: checks those rows against the paper's own averages and computes the numbers that the note
  adds: where the gain comes from, how many keys a step reads, how much memory the stored keys and values take.

Run with `python3 arithmetic.py` (standard library only). Last run on 30 December 2026 with Python 3.
No model was run for this note.
