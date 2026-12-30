Date models of the note "Encoder-Decoder Transformers"

xattn_lab.py          trains, evaluates and exports the models (July to December 2026)
runs/s0, s1, s2       configuration, training log and evaluation of each seed; s0 and s2
                      also hold their int8 weights (s1's are in figure/, for the page)
figure/               the page's weights, and reference runs its code is tested against
                      (initial.json fed an earlier version of the figure)
cover.py              hides source letters and counts what breaks
                        table     3,000 unseen dates for each seed -> cover.json
                        controls  the month again, comparing letters of the same name;
                                  what the marks behind a day are worth; every wrong day
                                                                     -> controls.json
                        subsets   every way to cover 1 to 3 letters of one date, and which one or two
                                  cost the day its 0 -> subsets.json
                        examples  the single dates quoted in the note -> examples.json
cross_attention.py    the listing in the note
block.py              the PyTorch decoder layer in the note
test_listings.py      both listings against xattn_lab.py, and that shuffling the source without
                      positions only shuffles the encoder's output

Run from this folder with Python 3.13 and
  pip install numpy autograd==1.9.1 babel==2.19.0        (torch and einops for test_listings.py)
  python cover.py table        # about 10 minutes on one core
  python cover.py controls     # about 5
  python test_listings.py

cover.py ran on 29 and 30 December 2026 (NumPy 2.5.3, Babel 2.19.0, 4-vCPU Intel Xeon). The weights
of seeds 0 and 2 were made that day by training again with xattn_lab.py: losses and accuracies
in the log are the same to the last digit as in runs/s*/train.txt. Nothing in the note is a timing
except "about 6 minutes" of training, which is CPU time from runs/s*/meta.json.
