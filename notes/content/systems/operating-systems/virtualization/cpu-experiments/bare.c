// A program with no C library: it only exits. gcc -O1 -static -nostdlib. With -DCPUIDS=68 it runs that many cpuid instructions first.
#ifndef CPUIDS
#define CPUIDS 0
#endif
void _start(void) {
  for (int i = 0; i < CPUIDS; i++) { unsigned a = 4, c = 0; __asm__ volatile("cpuid" : "+a"(a), "+c"(c) :: "ebx", "edx"); }
  __asm__ volatile("mov $60, %eax; xor %edi, %edi; syscall");
}
