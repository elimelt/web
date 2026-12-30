#!/bin/sh
# Compiles and runs the small programs of the note and prints what they print.
#   ./record.sh > record.txt
here=$(cd "$(dirname "$0")" && pwd)
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
cd "$dir" || exit 1
mkdir dir && touch dir/a dir/b dir/c
for p in pipeline pipeline_cut pipeline_fewer twice locked; do
  gcc -O1 -w -pthread -o $p "$here/$p.c" || exit 1
done
say() { echo "\$ $*"; }
say ./pipeline
timeout 5 ./pipeline
for how in order flag none; do
  for cmd in ls yes; do
    say ./pipeline_fewer $how $cmd
    # its own process group, so that a hung child is stopped with it
    timeout -s KILL 1 setsid -w timeout 0.5 ./pipeline_fewer $how $cmd
    case $? in 124 | 137) echo "(hung, stopped after 0.5 s)" ;; esac
  done
done
say "./twice  (to a terminal)"
script -qec ./twice /dev/null | tr -d '\r'
say "./twice | cat"
./twice | cat
say ./locked
./locked
# wc forgets only its spare write end (line 5 of pipeline_cut.c) and hangs
say "ls -l /proc/PID/fd  (of the hung wc)"
setsid ./pipeline_cut 32 ls </dev/null >out 2>err &
sleep 0.5
shell=$!
wc=$(pgrep -P $shell -x wc)
ls -l /proc/$wc/fd | sed 1d
echo "syscall $(cut -d' ' -f1,2 /proc/$wc/syscall)"
kill $wc
wait
