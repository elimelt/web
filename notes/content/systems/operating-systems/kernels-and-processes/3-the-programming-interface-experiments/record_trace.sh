#!/bin/sh
# Records the system calls dash makes to run `ls /etc | wc -l`, with strace
# following every child (-f), absolute timestamps (-ttt) and the object behind
# each descriptor (-y). stdin is /dev/null and stdout/stderr are files in the
# working directory, so every descriptor names a real object.
#   ./record_trace.sh > trace.txt
set -e
dir=$(mktemp -d)
cd "$dir"
strace -f -ttt -y -s 24 \
  -e trace=execve,clone,clone3,fork,vfork,pipe,pipe2,dup,dup2,dup3,openat,open,close,read,write,wait4,waitid,exit_group,exit \
  -o "$dir/trace" /bin/sh -c 'ls /etc | wc -l' < /dev/null > "$dir/out.txt" 2> "$dir/err.txt"
# replace the temporary directory's name so the trace is the same on every machine
sed "s#$dir/##g" "$dir/trace"
echo "# out.txt: $(cat "$dir/out.txt")" >&2
rm -rf "$dir"
