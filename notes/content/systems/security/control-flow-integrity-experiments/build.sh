#!/bin/sh
# Compile (not link, not run) the server files of Redis 8.4 for classes.py.
# usage: build.sh <redis checkout> <output folder>
R=$(realpath "$1"); mkdir -p "$2"; cd "$2" || exit 1
printf '#define REDIS_GIT_SHA1 "0"\n#define REDIS_GIT_DIRTY "0"\n#define REDIS_BUILD_ID "0"\n#define REDIS_BUILD_ID_RAW "0"\n#include "version.h"\n' > release.h
I="-I. -I$R/src"; for d in hiredis linenoise lua/src hdr_histogram fpconv fast_float xxhash; do I="$I -I$R/deps/$d"; done
for f in $(sed -n 's/^REDIS_SERVER_OBJ=//p' "$R/src/Makefile"); do
  clang -c -O2 -std=gnu11 -w -ffunction-sections -fsanitize=kcfi -fcf-protection=branch -DREDIS_STATIC= $I "$R/src/${f%.o}.c" -o "$f"
  clang -fsyntax-only -Xclang -ast-dump -fno-color-diagnostics -std=gnu11 -w -DREDIS_STATIC= $I "$R/src/${f%.o}.c" |
    sed -n "s/^[|\`]-FunctionDecl .* \([A-Za-z_0-9]*\) '\([^']*\)'.*/\1\t\2/p" | sort -u > "${f%.o}.types"
done
# The listings in the note: Ubuntu's gcc, and Clang for Arm with the flags that Arm distributions use.
gcc -c -O2 -std=gnu11 -w $I "$R/src/adlist.c" -o gcc-adlist.obj
clang --target=aarch64-linux-gnu -mbranch-protection=standard -c -O2 -std=gnu11 -w $I -idirafter /usr/include/x86_64-linux-gnu -D__x86_64__ "$R/src/adlist.c" -o arm-adlist.obj
