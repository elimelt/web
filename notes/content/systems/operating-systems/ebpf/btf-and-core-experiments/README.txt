# BTF and CO-RE experiments

Files for the CO-RE relocation figure and the BTF numbers in the note.

- `core.bpf.c`: a `raw_tp/sched_process_exec` program that reads `tgid`, `real_parent->tgid`, `comm`, `mm->total_vm` and `mm->exe_file->f_inode->i_ino` with `BPF_CORE_READ()`, and tests `bpf_core_field_exists(struct inode, i_atime_sec)`. Nine CO-RE relocations.
- `corerelo.c`: opens and loads the object with libbpf, optionally against a custom target BTF (`btf_custom_path`), and prints libbpf's relocation log.
- `relo618.txt`, `relo68.txt`: that log against Linux 6.18 (the test machine's own `/sys/kernel/btf/vmlinux`) and against Ubuntu's 6.8.0-155-generic kernel.
- `extract.py`: pulls the raw BTF blob out of a compressed bzImage.
- `btfparse.py`: a minimal reader for raw BTF (types, names, struct members).
- `gen_data.py`: writes the figure's `data.ts` and the test fixture.

The BTF blobs themselves (5.5 and 6.1 MB) are not committed.

## Commands

Linux 6.18.44 test machine, clang 18.1.3, libbpf 1.3 (Ubuntu 24.04 `libbpf-dev`), Python 3.

```sh
# BTF of the running kernel, and a vmlinux.h made from it
cp /sys/kernel/btf/vmlinux btf618.bin
bpftool btf dump file /sys/kernel/btf/vmlinux format c > vmlinux.h

# BTF of Ubuntu's 6.8.0-155-generic kernel, from its package
apt-get download linux-image-unsigned-6.8.0-155-generic
dpkg-deb -x linux-image-unsigned-6.8.0-155-generic_6.8.0-155.155_amd64.deb x
python3 extract.py x/boot/vmlinuz-6.8.0-155-generic btf68.bin
# zstd frame at offset 21196; BTF at offset 33859920: 6119440 bytes

# compile, then relocate against each kernel's BTF
clang -O2 -g -target bpf -I. -c core.bpf.c -o core.bpf.o
cc -O2 -o corerelo corerelo.c -lbpf
sudo ./corerelo core.bpf.o            > relo618.txt   # target: the running kernel
sudo ./corerelo core.bpf.o btf68.bin  > relo68.txt    # target: the 6.8 BTF

# figure data and test fixture
python3 gen_data.py btf618.bin btf68.bin core.bpf.o relo618.txt relo68.txt \
  ../../../../../quartz-site/plugins/mdx/src/components/core-reloc/data.ts \
  ../../../../../quartz-site/plugins/mdx/test/core-reloc.fixture.json
```

`corerelo` loads the program only against the running kernel. With `btf68.bin` as the target, the offsets it computes are for the 6.8 layout, so the load on 6.18 succeeds but the program would read the wrong fields; only the relocation log is used from that run.

`extract.py` was rerun on the downloaded `vmlinuz-6.8.0-155-generic` and produced a file byte-identical to the `btf68.bin` used for the figure.
