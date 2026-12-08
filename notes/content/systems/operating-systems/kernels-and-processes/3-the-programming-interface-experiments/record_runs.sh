#!/bin/sh
# Records N traces of the pipeline into DIR/t1.txt ... DIR/tN.txt.
#   ./record_runs.sh DIR 30
#   python3 trace_to_json.py DIR > figure.json
set -e
mkdir -p "$1"
i=1
while [ "$i" -le "$2" ]; do
  "$(dirname "$0")/record_trace.sh" > "$1/t$i.txt" 2>/dev/null
  i=$((i + 1))
done
