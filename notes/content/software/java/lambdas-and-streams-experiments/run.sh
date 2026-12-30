#!/bin/sh
# Runs everything the note prints or claims. Needs a JDK, 21 or later.
set -eu
unset JAVA_TOOL_OPTIONS
cd "$(dirname "$0")"
java Laziness.java > laziness.txt
java LoopsAndStreams.java > pairs.json
java Stages.java > stages.json
java Claims.java > claims.txt
# Two programs that must not compile, and why.
for f in NoCount NoVar; do javac $f.java 2>&1 || true; done > no-compile.txt
# sorted() on a source without an end keeps collecting until memory is gone.
java -Xmx32m Endless.java 2>&1 | head -n 1 > endless.txt || true
