# kernel.S: a kernel with three system calls and one user program.
# A teaching kernel: one processor, no interrupts, no SMEP or SMAP.
# run.sh chooses the defences: -DSTACK -DFLAGS -DBOUNDS -DPOINTER -DREGS
# and the program: -DATTACK=1..5 (0: a well-behaved program).
#define USER_LO 0x200000
#define USER_HI 0x400000
.section .mb,"a"
.align 4
.long 0x1BADB002, 0, -(0x1BADB002)
.text
.code32
.globl _start
_start:
  cli
  mov $boot_stack_top, %esp
# page tables: 0-2 MiB kernel only, 2-4 MiB user
  movl $(pdpt+7), pml4
  movl $(pd+7), pdpt
  movl $0x83, pd
  movl $(0x200000+0x87), pd+8
  mov $pml4, %eax
  mov %eax, %cr3
  mov $0x20, %eax
  mov %eax, %cr4
  mov $0xC0000080, %ecx
  rdmsr
  or $0x101, %eax          # long mode, SYSCALL enable
  wrmsr
  mov $0x80000001, %eax
  mov %eax, %cr0
  lgdt gdtr
  ljmp $8, $start64
.code64
start64:
  mov $0x10, %eax
  mov %eax, %ss
  mov %eax, %ds
  mov %eax, %es
  mov $boot_stack_top, %rsp
  mov $tss, %rax           # TSS descriptor base
  mov %ax, gdt+0x28+2
  shr $16, %rax
  mov %al, gdt+0x28+4
  mov %ah, gdt+0x28+7
  mov $0x28, %eax
  ltr %ax
  mov $idt, %rdi           # every vector goes to a stub
  mov $stubs, %rsi
  xor %ecx, %ecx
1: mov %rsi, %rax
  mov %ax, (%rdi)
  movw $8, 2(%rdi)
  movw $0x8E00, 4(%rdi)
  shr $16, %rax
  mov %ax, 6(%rdi)
  add $16, %rdi
  add $16, %rsi
  inc %ecx
  cmp $32, %ecx
  jne 1b
  lidt idtr
  mov $0xC0000081, %ecx    # STAR: kernel cs 8, user cs 0x18+16|3
  xor %eax, %eax
  mov $0x00130008, %edx
  wrmsr
  mov $0xC0000082, %ecx    # LSTAR: the one entry point
  mov $entry, %eax
  xor %edx, %edx
  wrmsr
  mov $0xC0000084, %ecx    # the flag mask
#ifdef FLAGS
  mov $0x47700, %eax       # TF IF DF IOPL NT AC
#else
  xor %eax, %eax
#endif
  xor %edx, %edx
  wrmsr
  mov $user, %ecx
  mov $0x2, %r11d
  mov $user_stack_top, %rsp
  sysretq

.globl entry
entry:
#ifdef STACK
  mov %rsp, user_rsp
  mov $kernel_stack_top, %rsp
#endif
  push %rcx                # return address
  push %r11                # flags
  push %rdx
  push %r8
#ifdef BOUNDS
  cmp $3, %rax
  jae bad
#endif
  call *table(,%rax,8)
back:
#ifdef REGS
  pop %r8
  pop %rdx
#else
  add $16, %rsp
#endif
  pop %r11
  pop %rcx
#ifdef STACK
  mov user_rsp, %rsp
#endif
  sysretq
bad:
  mov $-38, %rax
  jmp back

sys_isadmin:               # 0: returns admin
  mov key, %r8             # as if it compared the key
  mov admin, %rax
  ret
sys_write:                 # 1: rdi = address, rsi = length
#ifdef POINTER
  cmp $USER_LO, %rdi
  jb 2f
  mov $USER_HI, %rdx
  sub %rdi, %rdx
  jb 2f
  cmp %rdx, %rsi
  ja 2f
#endif
  mov $0x3f8, %edx
1: test %rsi, %rsi
  jz 3f
  mov (%rdi), %al
  out %al, %dx
  inc %rdi
  dec %rsi
  jmp 1b
2: mov $-14, %rax
  ret
3: xor %eax, %eax
  ret
sys_exit:                  # 2: the kernel reports its own state
  mov $boot_stack_top, %rsp
  mov $m_admin, %rsi
  call puts
  mov admin, %rax
  call hex
  jmp off

puts: mov $0x3f8, %edx
1: lodsb
  test %al, %al
  jz 2f
  out %al, %dx
  jmp 1b
2: ret
hex:                       # rax
  mov %rax, %r9
  mov $16, %r10d
  mov $0x3f8, %edx
1: rol $4, %r9
  mov %r9, %rax
  and $15, %eax
  mov digits(%rax), %al
  out %al, %dx
  dec %r10d
  jnz 1b
  ret
off: mov $0, %al
  mov $0xf4, %dx
  out %al, %dx
  hlt

.align 16
stubs:
.set v, 0
.rept 32
.align 16
  .if v == 1
  jmp debug
  .else
  push $v
  jmp trap
  .endif
.set v, v+1
.endr
debug:                     # single-step: clear TF in the frame, go on
  andq $~0x100, 16(%rsp)
  iretq
trap:                      # anything else: report and stop
  mov %rsp, %rbp
  mov $boot_stack_top, %rsp
  mov $m_trap, %rsi
  call puts
  mov (%rbp), %rax
  call hex
  mov $m_admin, %rsi
  call puts
  mov admin, %rax
  call hex
  jmp off

.data
.align 8
table: .quad sys_isadmin, sys_write, sys_exit
.fill 16,8,0
admin: .quad 0
.fill 16,8,0
key:   .ascii "hunter2!"
user_rsp: .quad 0
m_admin: .asciz " admin="
m_trap:  .asciz " trap="
digits: .ascii "0123456789abcdef"
.align 8
gdt: .quad 0, 0x00af9b000000ffff, 0x00cf93000000ffff, 0x00cff3000000ffff, 0x00affb000000ffff
  .quad 0x0000890000000067, 0
gdtr: .word .-gdt-1
  .long gdt, 0
idtr: .word 32*16-1
  .quad idt
.align 16
tss: .long 0
  .quad kernel_stack_top
  .fill 23,4,0
.bss
.align 4096
pml4: .skip 4096
pdpt: .skip 4096
pd: .skip 4096
idt: .skip 512
.skip 4096
boot_stack_top: .skip 4096
.align 16
kernel_stack_top:

.section .user,"awx"
user:
#if ATTACK == 1
  mov $admin+8, %rsp
  xor %eax, %eax
  syscall
#elif ATTACK == 2
  mov $user_stack_top, %rsp
  xor %eax, %eax
  pushq $0x1b              # ss
  pushq $admin+16          # rsp
  pushq $0x102             # flags: single-step
  pushq $0x23              # cs
  pushq $1f                # rip
  iretq                    # loads all five at once
1: syscall
#elif ATTACK == 3
  mov $fake, %rax
  sub $table, %rax
  shr $3, %rax             # table[rax] is fake
  syscall
#elif ATTACK == 4
  mov $1, %eax             # write
  mov $key, %edi
  mov $8, %esi
  syscall
#elif ATTACK == 5
  xor %eax, %eax           # isadmin
  syscall
  mov %r8, user_buf
  mov $1, %eax             # write
  mov $user_buf, %edi
  mov $8, %esi
  syscall
#else
  mov $1, %eax
  mov $user_buf, %edi
  mov $8, %esi
  syscall
#endif
  mov $user_stack_top, %rsp
  mov $2, %eax
  syscall                  # exit
payload:                   # what program 3 wants run in ring 0
  movq $1, admin
  ret
.align 8
fake: .quad payload
user_buf: .ascii "hi there"
.align 16
.skip 4096
user_stack_top:
