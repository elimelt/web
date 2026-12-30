// Boots a Linux bzImage in a one-vCPU KVM guest, straight into 64-bit mode, with KVM's own interrupt controller
// and timer and a write-only serial port. Used to count exits; a write to port 0xf4 ends the run.
// boot KERNEL INITRD "cmdline"      gcc -O1 -static
#include <asm/bootparam.h>
#include <fcntl.h>
#include <linux/kvm.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <unistd.h>
#define MEM (384ul << 20)
#define MUST(x) ({ long r_ = (long)(x); if (r_ < 0) { perror(#x); exit(1); } r_; })
static size_t load(const char *f, char *to) { int fd = MUST(open(f, O_RDONLY)); size_t n = 0; ssize_t r; while ((r = read(fd, to + n, 1 << 20)) > 0) n += r; return n; }
int main(int c, char **v) {
  int kvm = MUST(open("/dev/kvm", O_RDWR)), vm = MUST(ioctl(kvm, KVM_CREATE_VM, 0));
  unsigned long map = 0xfffbc000; ioctl(vm, KVM_SET_TSS_ADDR, 0xfffbd000); ioctl(vm, KVM_SET_IDENTITY_MAP_ADDR, &map);
  MUST(ioctl(vm, KVM_CREATE_IRQCHIP, 0)); struct kvm_pit_config pit = {0}; MUST(ioctl(vm, KVM_CREATE_PIT2, &pit));
  char *ram = mmap(0, MEM, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  struct kvm_userspace_memory_region m = {.memory_size = MEM, .userspace_addr = (unsigned long)ram}; MUST(ioctl(vm, KVM_SET_USER_MEMORY_REGION, &m));
  static char img[32 << 20]; size_t n = load(v[1], img);
  struct setup_header *h = (void *)(img + 0x1f1); size_t off = (h->setup_sects + 1) * 512; memcpy(ram + 0x100000, img + off, n - off);
  struct boot_params *bp = (void *)(ram + 0x7000); bp->hdr = *h; unsigned long ird = 256ul << 20; size_t in = load(v[2], ram + ird);
  bp->hdr.type_of_loader = 0xff; bp->hdr.loadflags |= 1; bp->hdr.cmd_line_ptr = 0x20000; strcpy(ram + 0x20000, v[3]); bp->hdr.ramdisk_image = ird; bp->hdr.ramdisk_size = in;
  bp->e820_entries = 2; bp->e820_table[0] = (struct boot_e820_entry){0, 0x9fc00, 1}; bp->e820_table[1] = (struct boot_e820_entry){0x100000, MEM - 0x100000, 1};
  unsigned long *pml4 = (void *)(ram + 0x9000), *pdpt = (void *)(ram + 0xa000), *pd = (void *)(ram + 0xb000);
  pml4[0] = 0xa003; pdpt[0] = 0xb003; for (int i = 0; i < 512; i++) pd[i] = ((unsigned long)i << 21) | 0x83;
  int cpu = MUST(ioctl(vm, KVM_CREATE_VCPU, 0));
  struct kvm_cpuid2 *id = calloc(1, sizeof *id + 256 * sizeof(struct kvm_cpuid_entry2)); id->nent = 256; MUST(ioctl(kvm, KVM_GET_SUPPORTED_CPUID, id)); MUST(ioctl(cpu, KVM_SET_CPUID2, id));
  struct kvm_sregs s; MUST(ioctl(cpu, KVM_GET_SREGS, &s));
  struct kvm_segment cs = {.limit = ~0u, .selector = 0x10, .type = 11, .present = 1, .s = 1, .l = 1, .g = 1}, ds = {.limit = ~0u, .selector = 0x18, .type = 3, .present = 1, .s = 1, .db = 1, .g = 1};
  s.cs = cs; s.ds = s.es = s.fs = s.gs = s.ss = ds; s.cr3 = 0x9000; s.cr4 |= 1 << 5; s.cr0 |= 1u | 1u << 31; s.efer |= 0x500; MUST(ioctl(cpu, KVM_SET_SREGS, &s));
  struct kvm_regs r = {.rip = 0x100200, .rsi = 0x7000, .rflags = 2}; MUST(ioctl(cpu, KVM_SET_REGS, &r));
  struct kvm_run *run = mmap(0, MUST(ioctl(kvm, KVM_GET_VCPU_MMAP_SIZE, 0)), PROT_READ | PROT_WRITE, MAP_SHARED, cpu, 0);
  for (;;) {
    if (ioctl(cpu, KVM_RUN, 0) < 0) continue;
    if (run->exit_reason == KVM_EXIT_IO) {
      unsigned char *d = (unsigned char *)run + run->io.data_offset; int p = run->io.port;
      if (run->io.direction) { if (p == 0x3f8) { putchar(*d); fflush(stdout); } if (p == 0xf4) return 0; }
      else for (unsigned i = 0; i < run->io.count * run->io.size; i++) d[i] = p == 0x3fd ? 0x60 : p >= 0x3f8 && p <= 0x3ff ? 0 : 0xff;
    } else if (run->exit_reason == KVM_EXIT_MMIO) { if (!run->mmio.is_write) memset(run->mmio.data, 0xff, 8); }
    else { ioctl(cpu, KVM_GET_REGS, &r); printf("\nVMM: exit %d at rip %llx\n", run->exit_reason, r.rip); return 1; }
  }
}
