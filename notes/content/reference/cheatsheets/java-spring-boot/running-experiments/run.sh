#!/bin/bash
# Runs the commands of the page on the sample project and writes down what they said.
#   GRADLE=./gradlew bash run.sh      needs JDK 21, Gradle 8.14 or later, Maven Central
here=$(cd "$(dirname "$0")" && pwd)
work=${WORK:-$(mktemp -d)}
log=$work/../server-$$.txt
cp -r "$here/helloworld/." "$work"
cd "$work" || exit 1
g() { ${GRADLE:-gradle} --max-workers=1 "$@"; }
say() { printf '\n$ %s\n' "$*"; }
ask() { say "curl $*"; curl -s --noproxy localhost -w ' [%{http_code}]\n' "$@" | sed -E 's/"timestamp":"[^"]*"/"timestamp":"…"/; s/,"trace":.*,"message"/,"message"/'; }
up() { : > "$log"; "$@" >> "$log" 2>&1 & pid=$!; for _ in $(seq 90); do grep -qE 'Started Hello|FAILED|manifest' "$log" && break; sleep 1; done; }
port() { grep -oE 'Tomcat started on port [0-9]+' "$log" | tail -1; }
down() { kill $pid; wait $pid 2>/dev/null; echo "exit status $?"; }
downGradle() { pkill -f "$work.*HelloworldApplication"; wait $pid 2>/dev/null; }
src=src/main/java/com/example/helloworld

{
echo "# Spring Web and DevTools only, no controller yet"
cp build.gradle full.gradle
sed -i '/data-\|h2/d' build.gradle
mkdir ../held-$$ && mv $src/HelloController.java $src/Book*.java ../held-$$/
say ./gradlew bootRun; up g bootRun; port
ask localhost:8080/
cp ../held-$$/HelloController.java $src/; sleep 4
echo "# HelloController.java saved"
ask localhost:8080/
say ./gradlew classes; g classes 2>&1 | grep BUILD; sleep 5
ask localhost:8080/
downGradle
say "./gradlew bootRun --args='--server.port=9000'"; up g bootRun --args=--server.port=9000; port; downGradle
say "./gradlew bootRun --args='--spring.profiles.active=dev'"; up g bootRun --args=--spring.profiles.active=dev; grep -oE 'The following.*' "$log"; downGradle

say ./gradlew bootJar; g clean bootJar 2>&1 | grep BUILD
say ls build/libs; ls build/libs
say ./gradlew build; g build 2>&1 | grep BUILD
say ls -sh build/libs; ls -sh build/libs | grep -v total
echo "DevTools inside: $(unzip -l build/libs/helloworld-0.0.1-SNAPSHOT.jar | grep -c devtools)"
say java -jar build/libs/helloworld-0.0.1-SNAPSHOT-plain.jar; java -jar build/libs/helloworld-0.0.1-SNAPSHOT-plain.jar 2>&1 | grep -v JAVA_TOOL
say java -jar build/libs/helloworld-0.0.1-SNAPSHOT.jar; up java -jar build/libs/helloworld-0.0.1-SNAPSHOT.jar; port
ask localhost:8080/
first=$pid
echo "# the same again while the first one runs"
up java -jar build/libs/helloworld-0.0.1-SNAPSHOT.jar; wait $pid; echo "exit status $?"; grep -A4 '^Description' "$log"
pid=$first; say kill; down

echo; echo "# application.properties is read from the directory java starts in"
mkdir -p ../app-$$; cp build/libs/helloworld-0.0.1-SNAPSHOT.jar ../app-$$/app.jar; echo server.port=9000 > ../app-$$/application.properties
cd ../app-$$; say "java -jar app.jar, in the jar's directory"; up java -jar app.jar; port; down
cd /; say "java -jar .../app.jar, in /"; up java -jar "$work/../app-$$/app.jar"; port; down
cd "$work"

echo; echo "# with Rest Repositories, JPA, H2 and the Book classes"
cp full.gradle build.gradle; cp ../held-$$/Book*.java $src/
g bootJar 2>&1 | grep BUILD; up java -jar build/libs/helloworld-0.0.1-SNAPSHOT.jar; port
ask -X POST -H 'Content-Type: application/json' -d '{"title": "Dune"}' localhost:8080/books
ask localhost:8080/books
ask localhost:8080/
down

say ./gradlew bootBuildImage; g bootBuildImage 2>&1 | grep -E 'docker.sock|BUILD'
rm -rf ../held-$$ ../app-$$ "$log"
} > "$here/transcript.txt" 2>&1

mkdir -p src/test/java/com/example/helloworld
cp "$here/PrecedenceRecord.java" src/test/java/com/example/helloworld/
g cleanTest test --tests '*PrecedenceRecord' > /dev/null && SERVER_PORT=9005 g cleanTest test --tests '*PrecedenceRecord' > /dev/null
unset SERVER_PORT; sort -n precedence-0.txt precedence-16.txt > "$here/precedence.txt"
wc -l "$here/precedence.txt"
