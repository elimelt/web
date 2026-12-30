#ifndef NOP
#define NOP ".byte 0x0f, 0x1f, 0x44, 0x00, 0x00"
#define NOP_SIZE 5
#endif

__attribute__((noinline))
long add(long a, long b)
{
	volatile long x = a, y = b;

	/* A place left for a probe. */
	asm volatile(NOP);
	return x + y;
}
