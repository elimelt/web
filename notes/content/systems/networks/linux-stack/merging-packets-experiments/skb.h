enum { INTO_GRO, OUT_OF_GRO, INTO_TCP, TO_PROGRAM };
struct shot {
	unsigned long long skb;
	unsigned at, data, tail, end, len, data_len, truesize, mac, net, tcp;
	unsigned nr_frags, gso_size, gso_segs, frag_len, list, list_frags;
};
