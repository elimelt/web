#!/bin/bash
# Runs pid1.sh on common ways to start a container's program. Needs root, gcc, go, a JDK, node, python3, ruby, perl, php.
# usage: sudo ./table.sh > results.txt
set -eu
here=$(cd "$(dirname "$0")" && pwd)
d=$(mktemp -d); cd "$d"
unset JAVA_TOOL_OPTIONS
printf '#include <unistd.h>\nint main(){for(;;)pause();}\n' > plain.c
printf 'package main\nimport "time"\nfunc main(){time.Sleep(1000*time.Second)}\n' > sleep.go
printf 'public class S{public static void main(String[] a) throws Exception{Thread.sleep(1000000);}}\n' > S.java
gcc -O2 -o plain plain.c
gcc -O2 -o handler "$here/../runc/pause.c"   # exits on SIGTERM, like the pause container
go build -o gosleep sleep.go
javac S.java
uname -r; dash_v=$(dpkg-query -W -f '${Version}' dash); echo "bash $BASH_VERSION, dash $dash_v, $(go version), node $(node --version), $(python3 --version), $(ruby --version | cut -d' ' -f1-2), perl $(perl -e 'print $^V'), php $(php -r 'echo PHP_VERSION;'), java $(java --version | head -1 | cut -d' ' -f2)"
t() { r=$("$here/pid1.sh" 3 "$@" 2>/dev/null | tail -1); printf '%-46s %s\n' "$*" "$r"; }
t ./plain
t ./handler
t sleep 1000
t python3 -c 'import time; time.sleep(1000)'
t node -e 'setInterval(() => {}, 1000)'
t ruby -e 'sleep 1000'
t perl -e 'sleep 1000'
t php -r 'sleep(1000);'
t ./gosleep
t java -cp . S
t dash -c './handler'
t bash -c './handler'
t dash -c 'cd . && ./handler'
t bash -c 'cd . && ./handler'
t dash -c './handler; echo bye'
t bash -c './handler; echo bye'
t dash -c 'cd . && exec ./handler'
t bash -c 'trap "exit 0" TERM; sleep 1000'
t bash -c 'trap "exit 0" TERM; sleep 1000 & wait'
