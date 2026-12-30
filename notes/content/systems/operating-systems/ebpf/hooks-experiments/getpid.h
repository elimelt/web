static const struct { int offset, size; const char *text; } insn[] = {
	{0, 4, "endbr64"},
	{4, 5, "call __fentry__"},
	{9, 8, "mov %gs:current_task,%rdi"},
	{17, 2, "xor %edx,%edx"},
	{19, 5, "mov $0x1,%esi"},
	{24, 5, "call __task_pid_nr_ns"},
	{29, 2, "cltq"},
	{31, 1, "ret"},
};
