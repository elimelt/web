//@ from torvalds/linux v7.4 net/ipv4/tcp_input.c GPL-2.0
//@ lines 7365-7481
switch (sk->sk_state) {
case TCP_SYN_RECV:
//@ fold 7367-7384 Set up the connection: round-trip estimate, options, congestion control
	WRITE_ONCE(tp->delivered, tp->delivered + 1); /* SYN-ACK delivery isn't tracked in tcp_ack */
	if (!tp->srtt_us)
		tcp_synack_rtt_meas(sk, req);

	if (tp->rx_opt.tstamp_ok)
		tp->advmss -= TCPOLEN_TSTAMP_ALIGNED;

	if (req) {
		tcp_rcv_synrecv_state_fastopen(sk);
	} else {
		tcp_try_undo_spurious_syn(sk);
		tp->retrans_stamp = 0;
		tcp_init_transfer(sk, BPF_SOCK_OPS_PASSIVE_ESTABLISHED_CB,
				  skb);
		WRITE_ONCE(tp->copied_seq, tp->rcv_nxt);
	}
	tcp_ao_established(sk);
	smp_mb();
//@ end
	tcp_set_state(sk, TCP_ESTABLISHED);
	sk->sk_state_change(sk);

//@ fold 7388-7411 Wake the socket and set the send window
	/* Note, that this wakeup is only for marginal crossed SYN case.
	 * Passively open sockets are not waked up, because
	 * sk->sk_sleep == NULL and sk->sk_socket == NULL.
	 */
	if (sk->sk_socket)
		sk_wake_async(sk, SOCK_WAKE_IO, POLL_OUT);

	WRITE_ONCE(tp->snd_una, TCP_SKB_CB(skb)->ack_seq);
	tp->snd_wnd = ntohs(th->window) << tp->rx_opt.snd_wscale;
	tcp_init_wl(tp, TCP_SKB_CB(skb)->seq);

	if (!inet_csk(sk)->icsk_ca_ops->cong_control)
		tcp_update_pacing_rate(sk);

	/* Prevent spurious tcp_cwnd_restart() on first data packet */
	tp->lsndtime = tcp_jiffies32;

	tcp_initialize_rcv_mss(sk);
	if (tcp_ecn_mode_accecn(tp))
		tcp_accecn_third_ack(sk, skb, tp->syn_ect_snt);
	tcp_fast_path_on(tp);
	if (sk->sk_shutdown & SEND_SHUTDOWN)
		tcp_shutdown(sk, SEND_SHUTDOWN);

//@ end
	break;

case TCP_FIN_WAIT1: {
	int tmo;

//@ fold 7417-7419 TCP Fast Open
	if (req)
		tcp_rcv_synrecv_state_fastopen(sk);

//@ end
	if (tp->snd_una != tp->write_seq)
		break;

	tcp_set_state(sk, TCP_FIN_WAIT2);
//@ fold 7424-7463 Record the shutdown, wake close() and start the timeout
	WRITE_ONCE(sk->sk_shutdown, sk->sk_shutdown | SEND_SHUTDOWN);

	sk_dst_confirm(sk);

	if (!sock_flag(sk, SOCK_DEAD)) {
		/* Wake up lingering close() */
		sk->sk_state_change(sk);
		break;
	}

	if (READ_ONCE(tp->linger2) < 0) {
		tcp_done(sk);
		NET_INC_STATS(sock_net(sk), LINUX_MIB_TCPABORTONDATA);
		return SKB_DROP_REASON_TCP_ABORT_ON_DATA;
	}
	if (TCP_SKB_CB(skb)->end_seq != TCP_SKB_CB(skb)->seq &&
	    after(TCP_SKB_CB(skb)->end_seq - th->fin, tp->rcv_nxt)) {
		/* Receive out of order FIN after close() */
		if (tp->syn_fastopen && th->fin)
			tcp_fastopen_active_disable(sk);
		tcp_done(sk);
		NET_INC_STATS(sock_net(sk), LINUX_MIB_TCPABORTONDATA);
		return SKB_DROP_REASON_TCP_ABORT_ON_DATA;
	}

	tmo = tcp_fin_time(sk);
	if (tmo > TCP_TIMEWAIT_LEN) {
		tcp_reset_keepalive_timer(sk, tmo - TCP_TIMEWAIT_LEN);
	} else if (th->fin || sock_owned_by_user(sk)) {
		/* Bad case. We could lose such FIN otherwise.
		 * It is not a big problem, but it looks confusing
		 * and not so rare event. We still can lose it now,
		 * if it spins in bh_lock_sock(), but it is really
		 * marginal case.
		 */
		tcp_reset_keepalive_timer(sk, tmo);
	} else {
		tcp_time_wait(sk, TCP_FIN_WAIT2, tmo);
		goto consume;
	}
//@ end
	break;
}

case TCP_CLOSING:
	if (tp->snd_una == tp->write_seq) {
		tcp_time_wait(sk, TCP_TIME_WAIT, 0);
		goto consume;
	}
	break;

case TCP_LAST_ACK:
	if (tp->snd_una == tp->write_seq) {
		tcp_update_metrics(sk);
		tcp_done(sk);
		goto consume;
	}
	break;
}
