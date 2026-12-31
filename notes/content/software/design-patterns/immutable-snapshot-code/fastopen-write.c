//@ from torvalds/linux v7.4 net/ipv4/tcp_fastopen.c GPL-2.0
//@ lines 145-180
int tcp_fastopen_reset_cipher(struct net *net, struct sock *sk,
			      void *primary_key, void *backup_key)
{
	struct tcp_fastopen_context *ctx, *octx;
//@ fold 149-150 More variables
	struct fastopen_queue *q;
	int err = 0;
//@ end
//@ drop 151-151 comments
	ctx = kmalloc_obj(*ctx);
//@ fold 153-156 Out of memory
	if (!ctx) {
		err = -ENOMEM;
		goto out;
	}
//@ end
//@ drop 157-157 comments
	ctx->key[0].key[0] = get_unaligned_le64(primary_key);
	ctx->key[0].key[1] = get_unaligned_le64(primary_key + 8);
	if (backup_key) {
		ctx->key[1].key[0] = get_unaligned_le64(backup_key);
		ctx->key[1].key[1] = get_unaligned_le64(backup_key + 8);
		ctx->num = 2;
	} else {
		ctx->num = 1;
	}
//@ drop 167-167 comments
	if (sk) {
		q = &inet_csk(sk)->icsk_accept_queue.fastopenq;
		octx = unrcu_pointer(xchg(&q->ctx, RCU_INITIALIZER(ctx)));
	} else {
		octx = unrcu_pointer(xchg(&net->ipv4.tcp_fastopen_ctx,
					  RCU_INITIALIZER(ctx)));
	}
//@ drop 175-175 comments
	if (octx)
		call_rcu(&octx->rcu, tcp_fastopen_ctx_free);
out:
	return err;
}
//@ lines 117-123
static void tcp_fastopen_ctx_free(struct rcu_head *head)
{
	struct tcp_fastopen_context *ctx =
	    container_of(head, struct tcp_fastopen_context, rcu);
//@ drop 121-121 comments
	kfree_sensitive(ctx);
}
