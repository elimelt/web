#!/bin/sh
export PATH=/bin; mount -t proc proc /proc; mount -t sysfs sys /sys; mount -t devtmpfs dev /dev
[ -f /sys/module/page_reporting/parameters/page_reporting_order ] && echo "guest report order $(cat /sys/module/page_reporting/parameters/page_reporting_order)"
life 512; echo LIFE DONE; sleep 100
