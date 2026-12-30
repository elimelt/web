#!/bin/sh
# Compiles the sketch and prints every count the note gives. Needs a JDK, 21 or later.
# usage: sh run.sh > counts.txt
set -eu
cd "$(dirname "$0")"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
javac -d "$out" ./*.java
for main in CountMoves Stalled Regress Cycling; do
  echo "== $main"
  java -cp "$out" "$main"
done
