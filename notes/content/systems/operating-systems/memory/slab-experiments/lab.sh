#!/bin/sh
# lab.sh KERNEL DIR [qemu args]: boots a lab kernel under QEMU with DIR as /w and runs /w/run.sh
# there with busybox. The kernel is built with slab_lab.c included at the end of mm/slub.c and
# CONFIG_SLUB_TINY off, SLUB_DEBUG, SLAB_FREELIST_RANDOM, SLAB_FREELIST_HARDENED, SHRINKER_DEBUG,
# EXT4_FS and BLK_DEV_LOOP on. names.img is a small ext4 with d00 to d39 and f0000 to f2399 in them.
# One virtual CPU by default; with -icount every instruction takes 1 ns.
K=$1; D=$2; shift 2
T=$(mktemp -d); mkdir -p "$T/r/bin" "$T/r/proc" "$T/r/sys" "$T/r/dev" "$T/r/mnt" "$T/r/w"
cp /usr/bin/busybox "$T/r/bin/"; cp -r "$D/." "$T/r/w/"
cat > "$T/r/init" <<'I'
#!/bin/busybox sh
/bin/busybox --install -s /bin; export PATH=/bin
mount -t proc p /proc; mount -t sysfs s /sys; mount -t devtmpfs d /dev; mount -t debugfs g /sys/kernel/debug
cd /w; sh ./run.sh; echo GUEST-DONE; reboot -f
I
chmod +x "$T/r/init"; (cd "$T/r" && find . | cpio -o -H newc --quiet) > "$T/i"
timeout "${TIMEOUT:-85}" qemu-system-x86_64 -M q35 -accel tcg ${ICOUNT--icount shift=0,sleep=off} -cpu max,-la57,-erms,-fsrm \
  -smp "${CPUS:-1}" -m "${MEM:-512}" -nodefaults -display none -no-reboot -serial stdio -kernel "$K" -initrd "$T/i" \
  -append "console=ttyS0 quiet panic=-1 reboot=t tsc=reliable no_timer_check slab_nomerge" "$@" < /dev/null | tr -d '\r'
rm -r "${T:?}/r" "${T:?}/i"; rmdir "${T:?}"
