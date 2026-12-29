Scripts and results of the note "Bipartite graphs".

  two_sides.py         the painter printed in the note
  bipartite.py         Hopcroft-Karp as printed in the note
  matching.cpp         Hopcroft-Karp and Kuhn, timed on the graphs below
  build_graphs.py      makes the three graphs from MAINTAINERS and two git histories
  run.sh, analyze.py   the timed runs, and their medians
  check.py             compares the matching sizes with NetworkX
  check_two_sides.py   the painter against NetworkX, and the small counts in the note
  figure_graph.py      the reference for the figure in which one edge is cut
  results.jsonl        recorded runs; summary.json is analyze.py's output on them

To repeat the measurements, start in this folder:

  mkdir data && cd data
  B="--bare --filter=blob:none"
  curl -LO https://raw.githubusercontent.com/torvalds/linux/v6.18/MAINTAINERS
  git clone $B --shallow-since=2023-01-01 https://github.com/python/cpython.git cpython.git
  git clone $B --shallow-since=2025-06-01 https://github.com/torvalds/linux.git linux.git
  cd ..
  python3 build_graphs.py data graphs
  g++ -O2 -std=c++17 -o matching matching.cpp
  taskset -c 2,3 sh run.sh ./matching graphs > results.jsonl
  python3 analyze.py results.jsonl > summary.json
  python3 check.py graphs results.jsonl
