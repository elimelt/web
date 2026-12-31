//@ from torvalds/linux v7.4 fs/eventpoll.c GPL-2.0-or-later
//@ lines 1127-1149
static void ep_remove_epi(struct eventpoll *ep, struct epitem *epi)
{
//@ drop 1129-1130 a check that a lock is held
	rb_erase_cached(&epi->rbn, &ep->rbr);

	spin_lock_irq(&ep->lock);
	if (ep_is_linked(epi))
		list_del_init(&epi->rdllink);
	spin_unlock_irq(&ep->lock);
//@ drop 1137-1137 comments
//@ fold 1138-1138 Release the wakeup source
	wakeup_source_unregister(ep_wakeup_source(epi));
//@ end
//@ drop 1139-1145 comments
	kfree_rcu(epi, rcu);
//@ drop 1147-1148 a statistic
}
