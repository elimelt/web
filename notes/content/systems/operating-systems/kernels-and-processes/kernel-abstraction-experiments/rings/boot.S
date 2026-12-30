# boot.S: gets to 64-bit mode, and the ways into and out of a case.
# Memory: 0-2 MiB belongs to the kernel, 2-4 MiB to everybody, and the page
# at 4 MiB to whoever its user bit says.
.section .mb,"a"
.align 4
.long 0x1BADB002, 0, -(0x1BADB002)
.text
.code32
.globl _start
_start:
  cli
  mov $boot_stack, %esp
  movl $(pdpt+7), pml4
  movl $(pd+7), pdpt
  movl $0x83, pd
  movl $(0x200000+0x87), pd+8
  movl $(0x400000+0x83), pd+16
  mov $pml4, %eax
  mov %eax, %cr3
  mov $0x20, %eax
  mov %eax, %cr4
  mov $0xC0000080, %ecx
  rdmsr
  or $0x100, %eax
  wrmsr
  mov $0x80000001, %eax
  mov %eax, %cr0
  lgdt gdtr
  ljmp $8, $1f
.code64
1: mov $0x10, %eax
  mov %eax, %ss
  mov %eax, %ds
  mov %eax, %es
  mov $boot_stack, %rsp
  mov $tss, %rax
  mov %ax, gdt+0x28+2
  shr $16, %rax
  mov %al, gdt+0x28+4
  mov %ah, gdt+0x28+7
  mov $0x28, %eax
  ltr %ax
  call main
  mov $0xf4, %dx           # tells QEMU to stop
  out %al, %dx
  hlt

# enter(rip, cs, rflags, rsp, ss): starts a case, comes back when it traps
.globl enter
enter:
  push %rbx
  push %rbp
  push %r12
  push %r13
  push %r14
  push %r15
  mov %rsp, saved
  push %r8
  push %rcx
  push %rdx
  push %rsi
  push %rdi
  iretq

# One stub a vector. The processor aligns the stack to 16 bytes and pushes
# five words, or six with an error code, so bit 3 of rsp tells which.
.globl stubs
.align 16
stubs:
.set v, 0
.rept 129
.align 16
  mov $v, %esi
  jmp trap
.set v, v+1
.endr
trap:
  xor %ecx, %ecx
  xor %edx, %edx
  test $8, %rsp
  jnz 1f
  pop %rdx                 # the error code
  inc %ecx
1: mov %rsp, %rdi
  mov saved, %rbx          # leave the case, never to go back
  mov %rbx, %rsp
  call record              # record(frame, vector, error, has_error)
  pop %r15
  pop %r14
  pop %r13
  pop %r12
  pop %rbp
  pop %rbx
  ret

.globl tick
tick:                      # the timer: wakes hlt, then keeps quiet
  push %rax
  mov $0xff, %al
  out %al, $0x21
  mov $0x20, %al
  out %al, $0x20
  pop %rax
  iretq

.data
.align 8
gdt: .quad 0
  .quad 0x00af9b000000ffff # 0x08 kernel code
  .quad 0x00cf93000000ffff # 0x10 kernel data
  .quad 0x00affb000000ffff # 0x18 user code
  .quad 0x00cff3000000ffff # 0x20 user data
  .quad 0x0000890000000067, 0
gdtr: .word .-gdt-1
  .long gdt, 0
.align 16
tss: .long 0
  .quad trap_stack
  .fill 23,4,0
.bss
.align 4096
pml4: .skip 4096
pdpt: .skip 4096
.globl pd
pd: .skip 4096
saved: .skip 16
.skip 8192
boot_stack: .skip 8192
trap_stack: .skip 8192
.globl case_stack
case_stack: .skip 16

# The twelve. Each ends in int $0x80, a gate that is always open.
.section .user,"awx"
.globl cases
.align 8
cases: .quad hlt, read_cs, cli, popf_if, cpuid, int3
  .quad int14, iretq_3, iretq_0, rdmsr, load_kernel, popf_iopl
.globl answer
answer: .quad 0
hlt: hlt
  int $0x80
read_cs: mov %cs, %rax
  mov %rax, answer
  int $0x80
cli: cli
  int $0x80
popf_if: pushfq
  andq $~0x200, (%rsp)
  popfq
  int $0x80
popf_iopl: pushfq
  orq $0x3000, (%rsp)
  popfq
  int $0x80
cpuid: xor %eax, %eax
  cpuid
  int $0x80
int3: int3
  int $0x80
int14: int $14
  int $0x80
iretq_3: pushq $0x23
  pushq $user_stack
  pushfq
  pushq $0x1b
  pushq $1f
  iretq
1: int $0x80
iretq_0: mov %rsp, %rax
  pushq $0x10
  pushq %rax
  pushfq
  pushq $0x08
  pushq $1f
  iretq
1: int $0x80
rdmsr: mov $0xC0000080, %ecx
  rdmsr
  int $0x80
load_kernel: mov 0x400000, %al
  int $0x80
.align 16
.skip 4096
.globl user_stack
user_stack: .quad 0
