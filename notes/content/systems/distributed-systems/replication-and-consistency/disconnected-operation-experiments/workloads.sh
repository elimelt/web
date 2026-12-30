#!/usr/bin/env bash
# Record one workload's system calls on a fresh directory standing in for a
# Coda volume. Usage: ./workloads.sh WORKLOAD RUN OUTDIR
#   WORKLOAD: edit | edit644 | build | git | pip
# In edit the files have the mode 664 that tar gives them for root; in edit644
# they have 644, and vim then saves by renaming the original.
# Needs: strace, vim, gcc, make, git, python3; a clone of github.com/lua/lua
# at commit 750892d825210d0b311ead7b6a87956070af3116 in $LUA_SRC, and for
# "pip" a wheelhouse in $WHEELS made with
#   pip download requests==2.32.5 -d $WHEELS
set -euo pipefail
wl=$1 run=$2 out=$3
here=$(cd "$(dirname "$0")" && pwd)
vol=$(realpath -m "$out/vol-$wl-$run")
mkdir -p "$out" "$vol"
lua_tree() { git -C "$LUA_SRC" archive 750892d825210d0b311ead7b6a87956070af3116 | tar -x -C "$1"; }
case $wl in
  edit)  lua_tree "$vol"; cmd="python3 $here/typist.py" ;;
  edit644) lua_tree "$vol"; chmod 644 "$vol"/*.[ch]; cmd="python3 $here/typist.py" ;;
  build) lua_tree "$vol"; cmd="make -j2 >/dev/null && touch lapi.c lcode.c ltable.c && make -j2 >/dev/null && touch lgc.c && make -j2 >/dev/null" ;;
  git)   git clone -q --no-hardlinks "$LUA_SRC" "$vol/lua"; vol="$vol/lua"
         cmd='for k in 1 2 3 4 5; do sed -i "s/^\*\* \$Id: /** Id ($k): /" l$(echo api code gc table lex | cut -d" " -f$k).c; git status --short >/dev/null; git add -A; git commit -q -m "edit $k"; done' ;;
  pip)   cmd="python3 -m venv venv && PIP_DISABLE_PIP_VERSION_CHECK=1 venv/bin/pip install -q --no-index --find-links $WHEELS requests==2.32.5 && venv/bin/python -c 'import requests'" ;;
  *) echo "unknown workload $wl" >&2; exit 2 ;;
esac
python3 "$here/snapshot.py" "$vol" "$out/$wl-$run.before.json"
export GIT_AUTHOR_NAME=trace GIT_AUTHOR_EMAIL=trace@example.invalid
export GIT_COMMITTER_NAME=trace GIT_COMMITTER_EMAIL=trace@example.invalid
SYSCALLS=open,openat,openat2,creat,close,close_range,dup,dup2,dup3,fcntl,clone,clone3,fork,vfork,execve,execveat,chdir,fchdir,rename,renameat,renameat2,unlink,unlinkat,mkdir,mkdirat,rmdir,symlink,symlinkat,link,linkat,chmod,fchmod,fchmodat,fchmodat2,chown,fchown,lchown,fchownat,truncate,ftruncate,utime,utimes,utimensat,futimesat,mknod,mknodat
(cd "$vol" && strace -f -q -y -s 4096 -e signal=none -e trace=$SYSCALLS -o "$out/$wl-$run.strace" bash -c "$cmd")
python3 "$here/snapshot.py" "$vol" "$out/$wl-$run.after.json"
echo "$vol"
