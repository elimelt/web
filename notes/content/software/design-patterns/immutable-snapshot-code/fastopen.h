//@ from torvalds/linux v7.4 include/net/tcp.h GPL-2.0-or-later
//@ lines 2208-2212
struct tcp_fastopen_context {
	siphash_key_t	key[TCP_FASTOPEN_KEY_MAX];
	int		num;
	struct rcu_head	rcu;
};
