// The marks a packet leaves, shared by the kernel and the user half.
#define MARKS(X) \
	X(IRQ, "irq") X(IRQ_END, "irq_end") \
	X(SOFTIRQ, "softirq") X(SOFTIRQ_END, "softirq_end") \
	X(GRO, "gro") X(STACK, "stack") X(POLL_END, "poll_end") \
	X(READY, "ready") X(WAKING, "waking") \
	X(IPI_SEND, "ipi_send") X(IPI_ARRIVE, "ipi_arrive") \
	X(RUNNABLE, "runnable") X(SWITCH, "switch") \
	X(RECEIVED, "received")
#define AS_ENUM(id, name) id,
enum mark { NO_MARK, MARKS(AS_ENUM) NMARKS };

struct stamp {
	unsigned long long ns;
	unsigned int cpu, mark;
	unsigned long long a, b;
};
