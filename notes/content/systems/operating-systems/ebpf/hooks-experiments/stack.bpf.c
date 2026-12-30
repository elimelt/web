// Records the 20 words below the probed function's stack pointer.
#include <linux/bpf.h>
#include <linux/ptrace.h>
#include <bpf/bpf_helpers.h>

__u64 word[20];

SEC("uprobe")
int look(struct pt_regs *ctx)
{
	bpf_probe_read_user(word, sizeof(word), (void *)(ctx->rsp - sizeof(word)));
	return 0;
}

char LICENSE[] SEC("license") = "GPL";
