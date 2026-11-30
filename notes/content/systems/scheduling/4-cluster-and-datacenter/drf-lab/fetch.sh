#!/bin/sh
# Downloads the slice of the Google cluster trace (2011, clusterdata-2011-2)
# that the experiments use: machine capacities and 8 task_events parts spread
# over the 29-day trace (about 24 MB in all).
#   sh fetch.sh /path/to/data
set -e
D=${1:-data}
B=https://storage.googleapis.com/clusterdata-2011-2
mkdir -p "$D"
curl -sS -o "$D/machine_events.csv.gz" "$B/machine_events/part-00000-of-00001.csv.gz"
for i in 025 085 145 205 265 325 385 445; do
  curl -sS -o "$D/te-$i.csv.gz" "$B/task_events/part-00$i-of-00500.csv.gz"
done
