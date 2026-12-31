// hyp.c: a virtual machine with one processor and 4 KiB.
// gcc -static -o hyp hyp.c && ./hyp guest.bin
#include <fcntl.h>
#include <linux/kvm.h>
#include <stdio.h>
#include <sys/ioctl.h>
#include <sys/mman.h>
#include <unistd.h>

int main(int argc, char **argv) {
  int kvm = open("/dev/kvm", O_RDWR);
  int vm = ioctl(kvm, KVM_CREATE_VM, 0);
  int cpu = ioctl(vm, KVM_CREATE_VCPU, 0);

  // Its memory: one page of ours, at its address 0x1000.
  int rw = PROT_READ | PROT_WRITE;
  int own = MAP_SHARED | MAP_ANONYMOUS;
  char *ram = mmap(0, 4096, rw, own, -1, 0);
  read(open(argv[1], O_RDONLY), ram, 4096);
  struct kvm_userspace_memory_region mem = {
      .guest_phys_addr = 0x1000, .memory_size = 4096,
      .userspace_addr = (unsigned long)ram};
  ioctl(vm, KVM_SET_USER_MEMORY_REGION, &mem);

  // Its registers: begin at 0x1000.
  struct kvm_sregs s;
  ioctl(cpu, KVM_GET_SREGS, &s);
  s.cs.base = s.cs.selector = 0;
  ioctl(cpu, KVM_SET_SREGS, &s);
  struct kvm_regs r = {.rip = 0x1000, .rflags = 2};
  ioctl(cpu, KVM_SET_REGS, &r);

  // Its cpuid's answer to query 0, the processor's maker.
  struct {
    struct kvm_cpuid2 list;
    struct kvm_cpuid_entry2 maker;
  } id = {.list.nent = 1,
          .maker.ebx = 'H' | 'i' << 8 | '\n' << 16};
  ioctl(cpu, KVM_SET_CPUID2, &id);

  int size = ioctl(kvm, KVM_GET_VCPU_MMAP_SIZE, 0);
  struct kvm_run *run =
      mmap(0, size, rw, MAP_SHARED, cpu, 0);
  for (;;) {
    ioctl(cpu, KVM_RUN, 0);  // returns when KVM needs us
    if (run->exit_reason == KVM_EXIT_IO)
      putchar(*((char *)run + run->io.data_offset));
    else if (run->exit_reason == KVM_EXIT_HLT)
      return 0;
    else
      return printf("exit %d\n", run->exit_reason);
  }
}
