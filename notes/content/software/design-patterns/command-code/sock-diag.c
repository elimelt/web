//@ from torvalds/linux v7.4 net/core/sock_diag.c GPL-2.0
//@ lines 113-116
struct broadcast_sk {
	struct sock *sk;
	struct work_struct work;
};
//@ lines 143-173
static void sock_diag_broadcast_destroy_work(struct work_struct *work)
{
	struct broadcast_sk *bsk =
		container_of(work, struct broadcast_sk, work);
	struct sock *sk = bsk->sk;
//@ fold 148-151 Variables for the message
	const struct sock_diag_handler *hndl;
	struct sk_buff *skb;
	const enum sknetlink_groups group = sock_diag_destroy_group(sk);
	int err = -1;
//@ end
//@ drop 152-152 comments
//@ fold 153-169 Send the socket's final statistics to the listeners
	WARN_ON(group == SKNLGRP_NONE);

	skb = nlmsg_new(sock_diag_nlmsg_size(), GFP_KERNEL);
	if (!skb)
		goto out;

	hndl = sock_diag_lock_handler(sk->sk_family);
	if (hndl) {
		if (hndl->get_info)
			err = hndl->get_info(skb, sk);
		sock_diag_unlock_handler(hndl);
	}
	if (!err)
		nlmsg_multicast(sock_net(sk)->diag_nlsk, skb, 0, group,
				GFP_KERNEL);
	else
		kfree_skb(skb);
//@ end
out:
	sk_destruct(sk);
	kfree(bsk);
}
//@ lines 175-185
void sock_diag_broadcast_destroy(struct sock *sk)
{
//@ drop 177-177 comments
	struct broadcast_sk *bsk =
		kmalloc_obj(struct broadcast_sk, GFP_ATOMIC);
	if (!bsk)
		return sk_destruct(sk);
	bsk->sk = sk;
	INIT_WORK(&bsk->work, sock_diag_broadcast_destroy_work);
	queue_work(broadcast_wq, &bsk->work);
}
