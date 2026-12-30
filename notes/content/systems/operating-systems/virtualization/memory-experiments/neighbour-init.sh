#!/bin/busybox sh
/bin/busybox --install -s /bin; export PATH=/bin
mount -t proc proc /proc; mount -t sysfs sys /sys; mount -t devtmpfs dev /dev
mount -t ext4 -o ro /dev/vda /mnt
mount -t tmpfs t /mnt/tmp; mount -t proc proc /mnt/proc; mount -t devtmpfs dev /mnt/dev
for p in $(sed -n 's/.*run=\([^ ]*\).*/\1/p' /proc/cmdline | tr , ' '); do
  case $p in
    redis-server) chroot /mnt /bin/redis-server --save "" --port 0 --unixsocket /tmp/r > /dev/null 2>&1 & ;;
    perl) chroot /mnt /bin/perl -e 'print "perl has run\n"' ;;
    git) chroot /mnt /bin/git --version ;;
    tmux) chroot /mnt /bin/tmux -V ;;
  esac
done
sleep 4; ps | grep -v '\[' ; echo NEIGHBOUR UP; sleep 1000
