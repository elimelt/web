#!/bin/bash
# Usage: unmatched.sh LOG PLANES_CSV
# Whose flights have a tail number that the planes table lacks?
export LC_ALL=C

join -v 1 \
  <(awk '{print $5, $3}' "$1" | sort) \
  <(cut -d , -f 1 "$2" | sort) |
  awk '{print $2}' | sort | uniq -c |
  sort -r -n | head -n 5
