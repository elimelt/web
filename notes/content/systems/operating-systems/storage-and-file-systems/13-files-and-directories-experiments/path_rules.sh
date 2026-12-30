# Path rules, asked of the running kernel. Run as root: bash path_rules.sh
d=$(mktemp -d); trap 'rm -r "$d"' EXIT
chmod 755 "$d"; cd "$d"
mkdir -p a/b; echo hi > a/b/f.txt; ln -s a/b x
echo '$ ls -F'; ls -F
echo '$ cd x; cd ..; ls -F'; (cd x; cd ..; ls -F)
echo '$ ls -F x/..'; ls -F x/..
echo '$ cd -P x; cd ..; ls -F'; (cd -P x; cd ..; ls -F)
u() { setpriv --reuid 65534 --clear-groups "$@" 2>&1; }
echo '--- search without read: chmod 711 a'; chmod 711 a; u ls a; u cat a/b/f.txt
echo '--- read without search: chmod 744 a'; chmod 744 a; u ls a; u cat a/b/f.txt
chmod 755 a; echo "--- read a directory"; cat a 2>&1
