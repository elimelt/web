echo hello > f
exec 3< f
chmod 000 f

cat <&3
cat f
cat /dev/fd/3
