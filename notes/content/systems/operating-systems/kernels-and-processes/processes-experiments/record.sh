#!/bin/bash
# Makes every output the page prints or draws: ./record.sh > record.txt
# Needs root only for pidreuse, which works in a PID namespace of its own.
cd "$(dirname "$0")"
bin=$(mktemp -d)
trap 'rm -r "$bin"' EXIT
export TERM=dumb
for p in keep where pidreuse; do gcc -Wall -O1 -pthread -o "$bin/$p" $p.c || exit 1; done

look() {  # what /proc says about process $1
  echo "exe    $(readlink /proc/$1/exe || echo -)"
  echo "cwd    $(readlink /proc/$1/cwd || echo -)"
  echo "files  $(ls /proc/$1/fd | wc -l)"
  echo "maps   $(wc -l < /proc/$1/maps)"
  grep -E '^(Name|State|Pid|PPid|Uid|VmRSS|SigIgn)' /proc/$1/status
  # everything after the name in brackets: field 14 and 15 are CPU ticks, 52 the exit status
  sed 's/.*) //' /proc/$1/stat | awk '{ print "ticks  " $12 + $13; print "exit   " $50 }'
}

echo "== zombie: a child that exits under a parent that never waits"
cd /usr
sh -c 'sleep 1 & exec sleep 60' < /dev/null &
parent=$!
sleep 0.5; child=$(pgrep -P $parent)
echo "-- alive"; look $child
sleep 1.5
echo "-- exited"; look $child
ps -o pid,ppid,stat,rss,args --ppid $parent
kill -9 $child && echo sent
ps -o pid,stat,args -p $child
kill $parent; wait $parent 2> /dev/null
for i in $(seq 100); do [ -e /proc/$child ] || break; sleep 0.1; done
[ -e /proc/$child ] && echo "still there" || echo "gone once its parent was killed"
cd - > /dev/null

echo "== ignored: the same, but the shell ignores SIGCHLD before exec"
for shell in bash dash; do
  $shell -c "trap '' CHLD; sleep 1 & exec sleep 60" < /dev/null &
  parent=$!; sleep 2
  echo "$shell: $(grep SigIgn /proc/$parent/status), zombies: $(pgrep -r Z -P $parent | wc -l)"
  kill $parent; wait $parent 2> /dev/null
done

echo "== alarm: what each run of alarm.py has printed, and whether it still sleeps, after 5 s"
for how in plain handler ignore; do
  dash -c "echo \$\$ > $bin/$how.sh; python3 alarm.py $how; :" > "$bin/$how.txt" 2>&1 &
done
sleep 5
for how in plain handler ignore; do
  echo "$how: $(cat "$bin/$how.txt")$(pgrep -P "$(cat "$bin/$how.sh")" > /dev/null 2>&1 && echo 'still asleep')"
done
pkill -P "$(cat "$bin/ignore.sh")"; wait 2> /dev/null

echo "== where: one process, before and after exec of the same file"
"$bin/where"

echo "== keep: one process, its forked child, and itself after exec"
"$bin/keep"

echo "== pidreuse"
"$bin/pidreuse"
echo "pid_max here: $(cat /proc/sys/kernel/pid_max), CPUs: $(nproc)"
uname -sr
