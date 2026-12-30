// rings.c: a kernel that does nothing but run twelve instructions under every
// combination of five numbers: the mode, the I/O privilege level, the levels
// of gates 3 and 14, and the user bit of one page.
#include <stdint.h>
typedef uint64_t u64;
struct frame { u64 rip, cs, rflags, rsp, ss; };
struct gate { uint16_t low, segment; uint8_t ist, type; uint16_t mid; uint32_t high, zero; };

extern char stubs[], tick[], case_stack[], user_stack[];
extern volatile u64 pd[512], cases[12], answer;
void enter(u64 rip, u64 cs, u64 rflags, u64 rsp, u64 ss);

static struct gate idt[256] __attribute__((aligned(16)));

static void outb(uint16_t port, uint8_t v) { __asm__ volatile("outb %0, %1" :: "a"(v), "Nd"(port)); }
static void put(const char *s) { while (*s) outb(0x3f8, *s++); }
static void hex(u64 v) {
  char b[17]; int i = 16; b[16] = 0;
  do b[--i] = "0123456789abcdef"[v & 15]; while (v >>= 4);
  put(b + i);
}
static void column(u64 v) { put("\t"); hex(v); }

static void gate(int v, char *at, int level) {
  u64 a = (u64)at;
  idt[v] = (struct gate){a, 8, 0, 0x8e | level << 5, a >> 16, a >> 32, 0};
}

// vector, error code or "-", then the flags and the mode the case ended in
void record(struct frame *f, u64 vector, u64 error, u64 has_error) {
  column(vector);
  put("\t");
  if (has_error) hex(error); else put("-");
  column(f->rflags >> 9 & 1);
  column(f->rflags >> 12 & 3);
  column(f->cs & 3);
  column(answer);
}

static void arm_timer(void) {
  outb(0x43, 0x30); outb(0x40, 0); outb(0x40, 4); // one shot, about 1 ms
  outb(0x21, 0xfe);
}

void main(void) {
  static const char *names[] = {"hlt", "read_cs", "cli", "popf_if", "cpuid", "int3",
    "int14", "iretq_3", "iretq_0", "rdmsr", "load_kernel", "popf_iopl"};
  for (int v = 0; v < 129; v++) gate(v, stubs + 16 * v, 0);
  gate(0x20, tick, 0);
  gate(0x80, stubs + 16 * 0x80, 3);
  struct __attribute__((packed)) { uint16_t limit; u64 base; } idtr = {sizeof idt - 1, (u64)idt};
  __asm__ volatile("lidt %0" :: "m"(idtr));
  outb(0x20, 0x11); outb(0x21, 0x20); outb(0x21, 4); outb(0x21, 1); outb(0x21, 0xff);
  outb(0xa0, 0x11); outb(0xa1, 0x28); outb(0xa1, 2); outb(0xa1, 1); outb(0xa1, 0xff);

  put("mode\tiopl\tgate3\tgate14\tpage\tcase\tvector\terror\tIF\tIOPL\tend\tanswer\n");
  for (int s = 0; s < 32; s++) {
    int mode = s & 16 ? 0 : 3, iopl = s & 8 ? 3 : 0;
    int g3 = s & 4 ? 0 : 3, g14 = s & 2 ? 3 : 0, page = s & 1 ? 3 : 0;
    gate(3, stubs + 16 * 3, g3);
    gate(14, stubs + 16 * 14, g14);
    pd[2] = 0x400000 + (page ? 0x87 : 0x83);
    __asm__ volatile("invlpg (0x400000)");
    for (int i = 0; i < 12; i++) {
      hex(mode); column(iopl); column(g3); column(g14); column(page);
      put("\t"); put(names[i]);
      answer = 0;
      if (i == 0) arm_timer();
      enter(cases[i], mode ? 0x1b : 0x08, 0x202 | iopl << 12,
            (u64)(mode ? user_stack : case_stack), mode ? 0x23 : 0x10);
      put("\n");
      outb(0x21, 0xff);
    }
  }
}
