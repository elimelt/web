#!/bin/bash
# stories.sh ROOT: the small runs quoted on the page, in a tree made by mkroot.sh. Run as root; rosa is uid 1000.
R=$1; B=/usr/bin
sed '/PR_SET_NO_NEW_PRIVS/d' "$(dirname "$0")/box.c" | gcc -O1 -static -I"$INC" -x c -o "$R/tmp/box-unsafe" -
rosa() { chroot --userspec=1000:1000 --groups= "$R" "$@" 2>&1; echo "    -> $?"; }
H=/home/rosa; K=$H/.ssh/id_ed25519; SYS="r:/usr"

echo "== nested boxes: cat the key, or the data"
rosa $B/box $SYS r:$H/report -- $B/box r:/ -- $B/cat $K
rosa $B/box r:/ -- $B/box $SYS r:$H/report -- $B/cat $K
rosa $B/box $SYS r:$H/report -- $B/box $SYS r:$H/.ssh -- $B/cat $H/report/data.csv
rosa $B/box $SYS r:$H/report -- $B/box $SYS r:$H -- $B/cat $H/report/data.csv

echo "== one file, two names"
ln "$R$H/report/data.csv" "$R$H/alias.csv"
rosa $B/box $SYS r:$H/report -- $B/cat $H/report/data.csv
rosa $B/box $SYS r:$H/report -- $B/cat $H/alias.csv
rm "$R$H/alias.csv"
echo "== the granted folder is renamed while the program runs"
rosa $B/box $SYS rw:$H/report -- $B/python3 -S -c "
import os
print(open('$H/report/data.csv').readline().strip())
input()
print(open('$H/moved/data.csv').readline().strip())" < <(sleep 1; mv "$R$H/report" "$R$H/moved"; echo) 
mv "$R$H/moved" "$R$H/report"
echo "== a file is moved out of the granted folder"
mv "$R$H/report/data.csv" "$R$H/data.csv"
rosa $B/box $SYS r:$H/report -- $B/cat $H/data.csv
mv "$R$H/data.csv" "$R$H/report/data.csv"
echo "== a file is moved into it"
echo moved in > "$R$H/new.csv"; chown 1000:1000 "$R$H/new.csv"; mv "$R$H/new.csv" "$R$H/report/new.csv"
rosa $B/box $SYS r:$H/report -- $B/cat $H/report/new.csv
rm "$R$H/report/new.csv"
echo "== /etc/localtime is a link: named, and found"
rosa $B/box $SYS -- $B/cat /etc/localtime | head -c 4; echo
rosa $B/box $SYS -- $B/cat /etc/passwd

echo "== door, a set-user-ID program: free, in the box, in a box that did not ask for no_new_privs"
rosa $B/door
rosa $B/box $SYS -- $B/door
chroot "$R" /tmp/box-unsafe $SYS -- $B/python3 -S -c "
import os
os.setgroups([]); os.setresgid(1000,1000,1000); os.setresuid(1000,1000,1000)
os.execv('$B/door', ['door'])"
rosa /tmp/box-unsafe $SYS -- $B/door
echo "== a grant that is not a folder"
rosa $B/box $SYS r:/etc/passwd -- $B/cat /etc/passwd
echo "== a box whose list of refusals names only the rights it has rules for"
sed 's/= 2 \* FS(IOCTL_DEV) - 1, .*/= READ | FS(WRITE_FILE),/; /_access_net/,/SIGNAL,/d' "$(dirname "$0")/box.c" |
  sed 's/#define WRITE .*/#define WRITE FS(WRITE_FILE)/; /| FS(MAKE_REG)/d' | gcc -O1 -static -I"$INC" -x c -o "$R/tmp/box-short" -
cp -p "$R$K" "$R/tmp/key"
rosa /tmp/box-short $SYS r:$H/report -- $B/cat $K
rosa /tmp/box-short $SYS r:$H/report -- $B/python3 -S -c "import os; os.unlink('$K'); print('deleted')"
cp -p "$R/tmp/key" "$R$K"
rm "$R/tmp/box-unsafe" "$R/tmp/box-short" "$R/tmp/key"
