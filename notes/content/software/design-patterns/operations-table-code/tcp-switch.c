//@ from torvalds/linux v7.4 net/ipv4/tcp_cong.c GPL-2.0-only
//@ lines 253-270
static void tcp_reinit_congestion_control(struct sock *sk,
					  const struct tcp_congestion_ops *ca)
{
	struct inet_connection_sock *icsk = inet_csk(sk);
//@ drop 257-257 comments
	tcp_cleanup_congestion_control(sk);
	WRITE_ONCE(icsk->icsk_ca_ops, ca);
	icsk->icsk_ca_setsockopt = 1;
	memset(icsk->icsk_ca_priv, 0, sizeof(icsk->icsk_ca_priv));
//@ drop 262-262 comments
//@ fold 263-266 Whether packets announce support for congestion marks (ECN)
	if (ca->flags & TCP_CONG_NEEDS_ECN)
		INET_ECN_xmit_ect_1_negotiation(sk);
	else
		INET_ECN_dontxmit(sk);
//@ end
//@ drop 267-267 comments
	if (!((1 << sk->sk_state) & (TCPF_CLOSE | TCPF_LISTEN)))
		tcp_init_congestion_control(sk);
}
