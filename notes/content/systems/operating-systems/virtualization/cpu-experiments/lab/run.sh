#!/bin/bash
# run.sh DIR JOB [cpu=FLAGS] [args=A+B]: boots Linux on an emulated AMD machine with SVM and runs one job under its KVM.
# JOB: nest, or feat with cpu=host | cpu=host,kvm-pv-eoi=off | cpu=host,kvmclock=off
#   | cpu=host args=cpuidle_haltpoll.force=1+haltpoll.guest_halt_poll_ns=4000000+haltpoll.guest_halt_poll_grow_start=4000000
d=$1; job=$2; shift 2
timeout "${LIMIT:-200}" qemu-system-x86_64 -accel tcg,thread=multi -cpu EPYC,+svm -m 3072 -smp 2 -nographic -no-reboot -nodefaults -serial stdio \
  -kernel "$d/bzImage" -initrd "$d/outer.cpio.gz" -append "console=ttyS0 quiet panic=-1 job=$job kvm_amd.npt=0 $*" < /dev/null | tr -d '\r'
