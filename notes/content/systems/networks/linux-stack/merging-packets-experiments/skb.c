/* Prints what skb.bpf.o saw, one JSON line per sk_buff and point, for <seconds>. */
#include <bpf/bpf.h>
#include <bpf/libbpf.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include "skb.h"
static int show(void *c, void *d, size_t n)
{
	struct shot *s = d;
	static const char *at[] = { "into GRO", "out of GRO", "into TCP", "copy" };
	printf("{\"at\":\"%s\",\"skb\":\"%llx\",\"data\":%u,\"tail\":%u,\"end\":%u,\"len\":%u,\"data_len\":%u,\"truesize\":%u,\"mac\":%u,\"net\":%u,\"tcp\":%u,"
	       "\"nr_frags\":%u,\"frag0\":%u,\"gso_size\":%u,\"gso_segs\":%u,\"list\":%u,\"list_frags\":%u}\n", at[s->at], s->skb & 0xffffff,
	       s->data, s->tail, s->end, s->len, s->data_len, s->truesize, s->mac, s->net, s->tcp, s->nr_frags, s->frag_len, s->gso_size, s->gso_segs, s->list, s->list_frags);
	return 0;
}
int main(int argc, char **argv)
{
	struct bpf_object *o = bpf_object__open_file(argv[1], NULL);
	struct bpf_program *p;
	time_t stop = time(NULL) + atoi(argv[2]);
	if (!o || bpf_object__load(o)) return 1;
	bpf_object__for_each_program(p, o) if (!bpf_program__attach(p)) return 1;
	struct ring_buffer *rb = ring_buffer__new(bpf_object__find_map_fd_by_name(o, "out"), show, NULL, NULL);
	fprintf(stderr, "ready\n");
	while (time(NULL) < stop) ring_buffer__poll(rb, 100);
	return 0;
}
