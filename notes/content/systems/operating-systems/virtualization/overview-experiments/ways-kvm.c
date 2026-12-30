// The same critical section with hardware assistance: one KVM guest, and this program as its hypervisor.
// A hlt planted in the guest stands in for the arriving interrupt: both leave the guest once.
// gcc -O1 -static -o ways-kvm ways-kvm.c && ./ways-kvm >> ways.jsonl      (needs /dev/kvm)
#include <fcntl.h>
#include <linux/kvm.h>
#include <stdio.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/mman.h>
#include <unistd.h>

enum { STEPS = 7, VECTOR = 0x20, BASE = 0x1000, HANDLER = 0x1080 };
// pushf; pop ax; cli; mov [0x1100], bx; push ax; popf; nop; nop; out 0x10, al
static const unsigned char popf_code[] = {0x9c, 0x58, 0xfa, 0x89, 0x1e, 0, 0x11, 0x50, 0x9d, 0x90, 0x90, 0xe6, 0x10};
static const int popf_at[] = {0, 1, 2, 3, 7, 8, 9};
// the same up to the mov, then: test ah, 2; jz +1; sti; nop; nop; out 0x10, al
static const unsigned char sti_code[] = {0x9c, 0x58, 0xfa, 0x89, 0x1e, 0, 0x11, 0xf6, 0xc4, 2, 0x74, 1, 0xfb, 0x90, 0x90, 0xe6, 0x10};
static const int sti_at[] = {0, 1, 2, 3, 7, 12, 13};
// The guest's interrupt handler: pop ax (the address it interrupted), out 0x11, ax, hand it back, iret
static const unsigned char handler[] = {0x58, 0xe7, 0x11, 0x50, 0xcf};

static void run(int kvm, const char *restore, const unsigned char *code, int len, const int *at, int k) {
  int vm = ioctl(kvm, KVM_CREATE_VM, 0), cpu = ioctl(vm, KVM_CREATE_VCPU, 0);
  unsigned char *ram = mmap(0, 0x4000, PROT_READ | PROT_WRITE, MAP_SHARED | MAP_ANONYMOUS, -1, 0);
  struct kvm_userspace_memory_region mem = {.memory_size = 0x4000, .userspace_addr = (unsigned long)ram};
  ioctl(vm, KVM_SET_USER_MEMORY_REGION, &mem);
  memcpy(ram + BASE, code, len);
  memcpy(ram + HANDLER, handler, sizeof handler);
  ram[VECTOR * 4] = HANDLER & 255, ram[VECTOR * 4 + 1] = HANDLER >> 8;
  unsigned char saved = 0;
  if (k < STEPS) saved = ram[BASE + at[k]], ram[BASE + at[k]] = 0xf4;

  struct kvm_sregs s;
  ioctl(cpu, KVM_GET_SREGS, &s);
  s.cs.base = s.cs.selector = 0;
  ioctl(cpu, KVM_SET_SREGS, &s);
  struct kvm_regs r = {.rip = BASE, .rsp = 0x3000, .rflags = 0x202};
  ioctl(cpu, KVM_SET_REGS, &r);
  struct kvm_run *run = mmap(0, ioctl(kvm, KVM_GET_VCPU_MMAP_SIZE, 0), PROT_READ | PROT_WRITE, MAP_SHARED, cpu, 0);

  int stops = 0, windows = 0, pending = 0, lands = -1;
  for (;;) {
    if (pending && run->ready_for_interrupt_injection && run->if_flag) {
      struct kvm_interrupt irq = {VECTOR};
      if (!ioctl(cpu, KVM_INTERRUPT, &irq)) pending = 0;
    }
    run->request_interrupt_window = pending;   // "tell me when the guest will take one"
    if (ioctl(cpu, KVM_RUN, 0) < 0) continue;
    if (run->exit_reason == KVM_EXIT_HLT) {
      stops++, pending = 1;
      ram[BASE + at[k]] = saved;
      ioctl(cpu, KVM_GET_REGS, &r), r.rip = BASE + at[k], ioctl(cpu, KVM_SET_REGS, &r);
    } else if (run->exit_reason == KVM_EXIT_IRQ_WINDOW_OPEN) {
      stops++, windows++;
    } else if (run->exit_reason == KVM_EXIT_IO && run->io.port == 0x11) {   // our handler's report, not counted
      int ip = *(unsigned short *)((char *)run + run->io.data_offset) - BASE;
      for (lands = 0; lands < STEPS - 1 && at[lands] < ip; lands++) {}
    } else if (run->exit_reason == KVM_EXIT_IO) {
      break;
    } else {
      printf("exit %d\n", run->exit_reason);
      break;
    }
  }
  printf("{\"way\":\"hardware\",\"restore\":\"%s\",\"arrives\":", restore);
  k < STEPS ? printf("%d", k) : printf("null");
  printf(",\"lands\":");
  lands >= 0 ? printf("%d", lands) : printf("null");
  printf(",\"stops\":%d}\n", stops);
  close(cpu), close(vm);
}

int main(void) {
  int kvm = open("/dev/kvm", O_RDWR);
  if (kvm < 0) return perror("/dev/kvm"), 1;
  for (int k = 0; k <= STEPS; k++) {
    run(kvm, "popf", popf_code, sizeof popf_code, popf_at, k);
    run(kvm, "sti", sti_code, sizeof sti_code, sti_at, k);
  }
}
