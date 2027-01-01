//@ from torvalds/linux v7.4 include/net/tcp.h GPL-2.0-or-later
//@ lines 1372-1442
struct tcp_congestion_ops {
//@ drop 1373-1386 comments
	void (*cong_avoid)(struct sock *sk, u32 ack, u32 acked);
//@ drop 1388-1390 comments
	void (*cong_control)(struct sock *sk, u32 ack, int flag, const struct rate_sample *rs);
//@ drop 1392-1393 comments
	u32 (*ssthresh)(struct sock *sk);
//@ drop 1395-1395 comments
//@ fold 1396-1420 Optional operations, called at other events
	/* call before changing ca_state (optional) */
	void (*set_state)(struct sock *sk, u8 new_state);

	/* call when cwnd event occurs (optional) */
	void (*cwnd_event)(struct sock *sk, enum tcp_ca_event ev);

	/* call when CA_EVENT_TX_START cwnd event occurs (optional) */
	void (*cwnd_event_tx_start)(struct sock *sk);

	/* call when ack arrives (optional) */
	void (*in_ack_event)(struct sock *sk, u32 flags);

	/* hook for packet ack accounting (optional) */
	void (*pkts_acked)(struct sock *sk, const struct ack_sample *sample);

	/* Override tcp_tso_autosize() (optional)
	 *
	 * If provided, this callback supplies the TSO segment target count
	 * instead of using tcp_tso_autosize(). The returned value is
	 * subsequently clamped to [1, sk->sk_gso_max_segs] by the caller.
	 *
	 * For the kernel callback path, mss_now originates from
	 * tcp_current_mss() and should never be zero.
	 */
	u32 (*tso_segs)(struct sock *sk, u32 mss_now);
//@ end
//@ drop 1421-1422 comments
	u32  (*undo_cwnd)(struct sock *sk);
//@ fold 1424-1430 More optional operations
	/* returns the multiplier used in tcp_sndbuf_expand (optional) */
	u32 (*sndbuf_expand)(struct sock *sk);

/* control/slow paths put last */
	/* get info for inet_diag (optional) */
	size_t (*get_info)(struct sock *sk, u32 ext, int *attr,
			   union tcp_cc_info *info);
//@ end
//@ drop 1431-1431 comments
	char 			name[TCP_CA_NAME_MAX];
//@ fold 1433-1436 Module, link in the list of algorithms, key, flags
	struct module		*owner;
	struct list_head	list;
	u32			key;
	u32			flags;
//@ end
//@ drop 1437-1438 comments
	void (*init)(struct sock *sk);
//@ drop 1440-1440 comments
	void (*release)(struct sock *sk);
} ____cacheline_aligned_in_smp;
