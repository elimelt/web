# Run as root. A set-user-ID root copy of tee stands in for `sudo tee`.
# Uid 1000 lets it write to a file of root's, first by name, then as its output.
set -u
D=$(mktemp -d /tmp/deputy.XXXX) && cd "$D" && chmod 755 .
cp /usr/bin/tee tee && chmod 4755 tee
echo old > report && chmod 644 report

setpriv --reuid 1000 --regid 1000 --clear-groups sh -c 'echo named | ./tee report > /dev/null'
echo "by name:      report now holds '$(cat report)'"
setpriv --reuid 1000 --regid 1000 --clear-groups sh -c 'echo piped | ./tee > report'
echo "by redirect:  report now holds '$(cat report)'"
rm -r "$D"
