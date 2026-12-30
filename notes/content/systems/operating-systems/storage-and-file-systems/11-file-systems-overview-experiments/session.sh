#!/bin/bash
# session.sh: the terminal sessions on the page, on two 64 MB ext4 volumes.
# Run as root. The mounts and process numbers are private to the script.
#   sudo bash session.sh > session.txt
set -u
if [ "${1:-}" != inside ]; then
  W=$(mktemp -d); trap 'rm -r "$W"' EXIT
  W=$W unshare --mount --pid --fork --mount-proc bash "$0" inside
  exit
fi
for v in srv mnt; do
  truncate -s 64M "$W/$v.img"
  mkfs.ext4 -q -F -m 0 -O ^has_journal "$W/$v.img"
  mount -o loop "$W/$v.img" /$v
done
# Holds app.log open, and adds 1 MB when it gets SIGUSR1.
cat > "$W/logger" <<'P'
import signal
open("/proc/self/comm", "w").write("logger")
log = open("/srv/app.log", "ab", 0)
if not log.tell():
    log.write(b"x" * 40 * 1024 * 1024)
more = lambda *_: log.write(b"y" * 1024 * 1024)
signal.signal(signal.SIGUSR1, more)
while True:
    signal.pause()
P
start() { exec -a logger python3 "$W/logger" & L=$!; sleep 1; }
r() { echo "\$ $*"; eval "$*" 2>&1; }
calls() { # what mv asks the kernel to do with the file, its reads and writes counted
  strace -o "$W/t" mv "$1" "$2"
  echo "\$ strace mv $1 $2"
  grep -E '^(renameat2|openat|unlinkat|copy_file_range|read|write)\(' "$W/t" | sed -n '/^renameat2/,$p' |
    awk '/^(read|write).*= [1-9]/ { n[substr($0, 1, 4)]++; next } { print }
         END { printf "reads %d, writes %d\n", n["read"], n["writ"] }'
}
cd /srv
echo 811 > /proc/sys/kernel/ns_last_pid
start
echo hello > notes.txt
head -c 12M /dev/zero > clip.mp4
head -c 6M /dev/zero > /mnt/photos.tar

echo "== deleted"
r "df -h --output=used,avail /srv"
r "rm app.log"
r "df -h --output=used,avail /srv"
r "du -sh /srv"
r "lsof -a +L1 /srv 2> /dev/null"
r "stat -L -c '%h names, %s bytes' /proc/$L/fd/3"
r "ln -L /proc/$L/fd/3 app.log"
r ": > /proc/$L/fd/3"
r "df -h --output=used,avail /srv"

echo "== links"
r "echo hello > notes.txt"
r "ln notes.txt shared.txt"
r "ln -s notes.txt link.txt"
r "ls -li *.txt"
r "rm notes.txt"
r "cat shared.txt"
r "cat link.txt"
r "echo new > notes.txt"
r "cat link.txt shared.txt"
rm ./*.txt
kill $L; wait $L 2>/dev/null

echo "== replaced"
r "echo hello > notes.txt"
r "ln notes.txt shared.txt"
r "echo more >> notes.txt"
r "cat shared.txt"
r "sed -i s/hello/goodbye/ notes.txt"
r "cat shared.txt"
r "ls -i notes.txt shared.txt"
rm ./*.txt

echo "== same file"
r "touch a; ln a b"
r "python3 -c 'import os; print(os.rename(\"a\", \"b\"))'"
r "ls a b"
r "mv a b"
rm a b

echo "== rotated"
start
r "ls -s --block-size=M app.log*"
r "mv app.log app.log.1"
kill -USR1 $L; sleep .3
echo "(logger writes 1 MB more)"
r "ls -s --block-size=M app.log*"
kill $L; wait $L 2>/dev/null

echo "== across"
r "ln clip.mp4 /mnt/clip.mp4"
calls clip.mp4 film.mp4
calls film.mp4 /mnt/film.mp4
mkdir one two; mount --bind one two; touch one/f
r "ln one/f two/g   # one directory, mounted in two places"

echo "== permissions"
mkdir home; echo secret > home/root.txt; chmod 600 home/root.txt; chown 1000:1000 home
cd home; as() { echo "\$ $*"; setpriv --reuid 1000 --regid 1000 --clear-groups bash -c "$*" 2>&1; }
as "ls -l root.txt"
as "cat root.txt"
as "rm -f root.txt; ls | wc -l"
cd ..

echo "== directories"
r "mkdir -p d/one d/two; stat -c '%h %n' d d/one"
r "python3 -c 'import os; os.link(\"d\", \"e\")' 2>&1 | tail -1"
umount two; cd /
