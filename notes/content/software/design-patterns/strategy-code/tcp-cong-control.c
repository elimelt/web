//@ from torvalds/linux v7.4 net/ipv4/tcp_input.c GPL-2.0
//@ lines 3898-3916
static void tcp_cong_control(struct sock *sk, u32 ack, u32 acked_sacked,
			     int flag, const struct rate_sample *rs)
{
	const struct inet_connection_sock *icsk = inet_csk(sk);
//@ drop 3902-3902 comments
	if (icsk->icsk_ca_ops->cong_control) {
		icsk->icsk_ca_ops->cong_control(sk, ack, flag, rs);
		return;
	}
//@ drop 3907-3907 comments
	if (tcp_in_cwnd_reduction(sk)) {
//@ drop 3909-3909 comments
		tcp_cwnd_reduction(sk, acked_sacked, rs->losses, flag);
	} else if (tcp_may_raise_cwnd(sk, flag)) {
//@ drop 3912-3912 comments
		tcp_cong_avoid(sk, ack, acked_sacked);
	}
	tcp_update_pacing_rate(sk);
}
