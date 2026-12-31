//@ from torvalds/linux v7.4 net/netfilter/nfnetlink_queue.c GPL-2.0-only
//@ lines 364-432
static void nf_reinject(struct nf_queue_entry *entry, unsigned int verdict)
{
//@ fold 366-385 Variables and safeguards
	const struct nf_hook_entry *hook_entry;
	const struct nf_hook_entries *hooks;
	struct sk_buff *skb = entry->skb;
	bool old_in_nf_duplicate;
	const struct net *net;
	unsigned int i;
	int err;
	u8 pf;

	DEBUG_NET_WARN_ONCE(current->in_nf_duplicate &&
			    !entry->in_nf_duplicate,
			    "%s called with unexpected duplication guard",
			    __func__);
	local_bh_disable();
	old_in_nf_duplicate = current->in_nf_duplicate;

	net = entry->state.net;
	pf = entry->state.pf;

	current->in_nf_duplicate = entry->in_nf_duplicate;
//@ end
	hooks = nf_hook_entries_head(net, pf, entry->state.hook);
//@ drop 387-387 comments
	i = entry->hook_index;
//@ fold 389-395 Drop the packet if the chain has become shorter
	if (!hooks || i >= hooks->num_hook_entries) {
		kfree_skb_reason(skb, SKB_DROP_REASON_NETFILTER_DROP);
		nf_queue_entry_free(entry);
		goto out;
	}

	hook_entry = &hooks->hooks[i];
//@ end

//@ drop 397-397 comments
	if (verdict == NF_REPEAT)
		verdict = nf_hook_entry_hookfn(hook_entry, skb, &entry->state);

//@ fold 401-404 Find the route again if the process changed the addresses
	if (verdict == NF_ACCEPT) {
		if (nf_reroute(skb, entry) < 0)
			verdict = NF_DROP;
	}
//@ end

	if (verdict == NF_ACCEPT) {
next_hook:
		++i;
		verdict = nf_iterate(skb, &entry->state, hooks, &i);
	}
//@ drop 411-411 comments
	switch (verdict & NF_VERDICT_MASK) {
	case NF_ACCEPT:
	case NF_STOP:
		entry->state.okfn(entry->state.net, entry->state.sk, skb);
		break;
	case NF_QUEUE:
		err = nf_queue(skb, &entry->state, i, verdict);
		if (err == 1)
			goto next_hook;
		break;
	case NF_STOLEN:
		break;
	default:
		kfree_skb(skb);
	}
//@ drop 427-427 comments
	nf_queue_entry_free(entry);
out:
//@ fold 430-431 Undo the safeguards
	current->in_nf_duplicate = old_in_nf_duplicate;
	local_bh_enable();
//@ end
}
