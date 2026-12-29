#!/bin/sh
# Builds the sample project with this note's classes in it and runs every claim.
#   GRADLE=./gradlew sh run.sh       needs JDK 21, Gradle 8.14 or later, Maven Central
set -e
here=$(cd "$(dirname "$0")" && pwd)
work=${WORK:-$(mktemp -d)}
cp -r "$here/../running-experiments/helloworld/." "$work"
main=$work/src/main/java/com/example
test=$work/src/test/java/com/example
mkdir -p "$test/helloworld/claims" "$test/stray"
cp "$here"/*.java "$main/helloworld/"
mv "$main/helloworld/ReviewControllerTests.java" "$test/helloworld/"
cp "$here"/claims/*.java "$test/helloworld/claims/"
mv "$test/helloworld/claims/StrayController.java" "$test/stray/"
cd "$work"
${GRADLE:-gradle} --no-daemon --max-workers=1 test 2>&1 |
  grep -E 'PASSED|FAILED|error:|Error|expected|BUILD' | tee "$here/results.txt"
