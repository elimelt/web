Behind the note ml/deep-learning/diffusion-models.

  tiny_diffusion.py       the listing in the note: the weighted average and the walk
  measure_guess.py        exact averages against trained networks; writes guess-results.json
  test_tiny_diffusion.py  the walk against diffusion2d.py's DDIM and DDPM, the closed form against brute force
  diffusion2d.py          trains and scores the small networks; writes results.json, weights-*, points-*, fixtures.json

    pip install numpy scipy scikit-learn
    python3 test_tiny_diffusion.py
    python3 diffusion2d.py train eight                       # seeds 1 and 2 for measure_guess.py
    python3 measure_guess.py steps placed swap copies error guidance

diffusion2d.py's results are from December 2026 on Python 3.13, NumPy 2.5, SciPy 1.18, one core of a
2.1 GHz Xeon. guess-results.json: 29 December 2026 (`placed`: 30 December), Python 3.13.18, NumPy 2.5.5, SciPy 1.18.1, the same
kind of machine. No GPU. The figures' own arithmetic is in src/figures/ml/deep-learning/diffusion-models/
and is tested against fixtures.json and tiny_diffusion.py.
