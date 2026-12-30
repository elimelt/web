#!/bin/bash
# record.sh KERNEL MODEL CLASS TRY OUT: boots one kernel once under QEMU and keeps its serial console.
# FEAT=NO_HRTICK turns that scheduler feature off, where the kernel has it.
# KERNEL is a bzImage, MODEL what goes after preempt=, CLASS fair or rt, TRY the bits of checks.patch.
timeout 170 qemu-system-x86_64 -M q35 -accel tcg -icount shift=0,sleep=off -cpu max,-la57,-erms,-fsrm \
  -smp 1 -m 512 -nodefaults -display none -no-reboot -serial "file:$5" -kernel "$1" -initrd "${INITRD:-ir.cpio}" \
  -append "console=ttyS0 quiet reboot=t preempt=$2 pvm_try=$4 ${FEAT:+feat=$FEAT }tsc=reliable no_timer_check mitigations=off -- $3 pvread ${N:-97} 100000" </dev/null
