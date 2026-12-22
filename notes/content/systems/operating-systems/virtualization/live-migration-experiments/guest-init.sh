#!/bin/sh
mount -t proc proc /proc; mount -t sysfs sys /sys; mount -t devtmpfs dev /dev
echo "guest up: $(cat /proc/version)"
for a in $(cat /proc/cmdline); do case $a in work=*) W=${a#work=};; esac; done
case "$W" in
  vmi) alpha-worker & beta-worker & beta-worker & sleep 1; echo PIDS; ps -o pid,comm | head -50; cat /proc/kallsyms | grep -E " (init_task|_text|linux_banner)$";;
  churn) cat /proc/kallsyms | grep -E " (init_task|_text)$"; (while :; do worker-short; done) & (while :; do worker-short; done) & ;;
  dirty*) ARGS=$(echo $W | tr ',' ' '); set -- $ARGS; shift; dirty "$@" & ;;
esac
echo READY
exec sh
