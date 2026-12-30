# The small guest directly under this KVM, traced; then the two thousand-fold guests inside a Linux guest, counted and partly traced.
echo 100000 > $T/buffer_size_kb; echo 0 > $T/tracing_on; echo 1 > $T/events/kvm/enable
echo 1 > $T/tracing_on; hyp /guest.bin; echo 0 > $T/tracing_on
echo TRACE; grep -v '^#' $T/trace | grep -E 'kvm_(entry|exit|cpuid|pio|page_fault|userspace_exit|emulate_insn)'; echo ENDTRACE
echo > $T/trace; echo 1 > $T/tracing_on
timeout 100 qemu-system-x86_64 -L /usr/share/qemu -enable-kvm -cpu host -m 512 -smp 1 -nographic -nodefaults -no-reboot -serial stdio -kernel /bzImage -initrd /inner.cpio \
  -append "console=ttyS0,115200 loglevel=8 printk.devkmsg=on panic=-1 reboot=t job=nest" < /dev/null > /tmp/o 2>&1
echo 0 > $T/tracing_on; cp $T/trace /tmp/t
for m in 1 3; do
  grep -v '^#' /tmp/t | awk -v m=$m '/kvm_cpuid/ && /4d41524b/ {n++; next} n==m' > /tmp/t$m; echo "TWO $m"
  awk '/ kvm_/ { r=$0; sub(/^.*: kvm_/,"kvm_",r); split(r,a," "); n=a[1]; if (n ~ /^kvm_(exit|userspace_exit|nested_vmexit|nested_vmexit_inject):$/) for(i=1;i<=NF;i++) if($i=="reason"||$i=="reason:") {n=n" "$(i+1); break}; c[n]++ } END {for (k in c) print c[k], k}' /tmp/t$m | sort -k1nr; echo ENDTWO
done
echo SAMPLE; sed -n '9000,9120p' /tmp/t1; echo ENDSAMPLE
