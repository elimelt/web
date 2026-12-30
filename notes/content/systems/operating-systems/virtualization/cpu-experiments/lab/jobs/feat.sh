# Counts, between two marks, why the guest left (X), what went on to QEMU (U), which registers it wrote or read (W) and hypercalls (H).
echo 150000 > $T/buffer_size_kb; echo 0 > $T/tracing_on
for e in kvm_exit kvm_cpuid kvm_userspace_exit kvm_msr kvm_hypercall; do echo 1 > $T/events/kvm/$e/enable; done
echo 1 > $T/tracing_on
timeout 90 qemu-system-x86_64 -L /usr/share/qemu -enable-kvm -cpu "$(arg cpu)" -m 384 -smp 1 -nographic -nodefaults -no-reboot -serial stdio -kernel /bzImage -initrd /inner.cpio \
  -append "console=ttyS0,115200 loglevel=8 printk.devkmsg=on panic=-1 reboot=t job=feat $(arg args)" < /dev/null > /tmp/o 2>&1
echo 0 > $T/tracing_on; grep -E "^OP |L2|kvm-guest" /tmp/o
grep -h -E "overrun|dropped" $T/per_cpu/cpu*/stats | tr '\n' ' '
echo COUNTS; grep -v '^#' $T/trace | awk '/kvm_cpuid/ && /4d41524b/ {m++; next}
/ kvm_exit:/ { for(i=1;i<=NF;i++) if($i=="reason") {r=$(i+1); if ($(i+2)!="rip") r=r"_"$(i+2)} c["X "m+0" "r]++; next }
/ kvm_userspace_exit:/ { for(i=1;i<=NF;i++) if($i=="reason") r=$(i+1); c["U "m+0" "r]++; next }
/ kvm_msr:/ { for(i=1;i<=NF;i++) if($i=="msr_write"||$i=="msr_read") c["W "m+0" "$i"_"$(i+1)]++; next }
/ kvm_hypercall:/ { for(i=1;i<=NF;i++) if($i=="nr") c["H "m+0" "$(i+1)]++ }
END {for(k in c) print k, c[k]}' | sort -k2n -k1 -k4nr; echo ENDCOUNTS
