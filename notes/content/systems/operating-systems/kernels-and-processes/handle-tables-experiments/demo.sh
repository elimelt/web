#!/bin/sh
# Runs every command line printed on the page, as an ordinary user, in an
# empty directory. Usage, as root: sh demo.sh > demo.txt
here=$(cd "$(dirname "$0")" && pwd)
dir=$(mktemp -d) && chmod 777 "$dir" && cd "$dir" || exit 1
for p in both nonblock first; do gcc -w -o $p "$here/$p.c"; done
cat > lines <<'END'
./both >log 2>log; cat log
./both >log 2>&1; cat log
./both 2>&1 >log; echo --; cat log
./both >>new 2>>new; cat new
./both >log 2>/proc/self/fd/1; cat log
./both 2>&1 >/dev/null | tr A-Z a-z
{ ./both; ./both; } >log 2>&1; wc -l <log
./both >log 2>&1; ./both >log 2>&1; wc -l <log
sleep 1 | { ./nonblock; cat; }
{ ./both; : >log; ./both; } >log 2>/dev/null
tr '\0' . <log
{ ./both; : >log; ./both; } >>log 2>/dev/null
tr '\0' . <log
./first
./first <&-
{ chmod 000 log; echo still writing; } >log
echo again >>log
chmod 600 log; cat log
END
echo "# $(uname -sr), dash $(dpkg-query -W -f='${Version}' dash), $(cat --version | head -n1)"
while IFS= read -r line; do
  printf "\$ %s\n" "$line"
  setpriv --reuid 65534 --regid 65534 --clear-groups dash -c "$line" 2>&1 </dev/null
done < lines
rm -r "$dir"
