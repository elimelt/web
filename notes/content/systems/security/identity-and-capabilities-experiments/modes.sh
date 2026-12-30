#!/bin/bash
# Who may read three files, by their permission bits. Run as root; prints modes.txt.
# The names exist only in a private mount namespace, over copies of passwd and group.
[ "$1" = inside ] || { unshare -m --propagation private "$0" inside; exit; }
set -e
T=$(mktemp -d); trap 'cd /; umount /etc/passwd /etc/group; rm -r "$T"' EXIT
printf 'root:x:0:0::/:/bin/sh\nweb:x:1000:1000::/:/bin/sh\nnoor:x:1001:1001::/:/bin/sh\nbob:x:1002:1002::/:/bin/sh\n' > "$T/passwd"
printf 'root:x:0:\nweb:x:1000:\nnoor:x:1001:\nbob:x:1002:\ncerts:x:50:web\n' > "$T/group"
mount --bind "$T/passwd" /etc/passwd; mount --bind "$T/group" /etc/group
chmod 755 "$T"; mkdir "$T/srv"; cd "$T/srv"
put() { echo x > "$1"; chown "$2" "$1"; chmod "$3" "$1"; }
put key.pem root:certs 0640; put list.txt noor:certs 0604; put old.log web:certs 0066
ls -l | awk 'NR > 1 { printf "%s %-5s %-6s %s\n", $1, $3, $4, $NF }'
for who in web bob; do
  as=(setpriv --reuid=$who --regid=$who --init-groups)
  echo "\$ id"; "${as[@]}" id
  for f in *; do "${as[@]}" cat $f > /dev/null 2>&1 && echo "$f: read" || echo "$f: refused"; done
done
