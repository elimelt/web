uname -r; echo 8388608 > /proc/sys/net/core/optmem_max
echo 8 > /proc/sys/kernel/printk
v() { grep -E "compact_(stall|fail|success)|pgmigrate_success|allocstall|oom_kill |drop_pagecache|pcp" /proc/vmstat | tr '\n' ' '; echo; }
v
./holes $ARGS
v
echo HEX; gzip -c /tmp/free.hex | base64; echo ENDHEX
