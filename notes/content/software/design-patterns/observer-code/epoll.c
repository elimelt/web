//@ from torvalds/linux v7.4 fs/eventpoll.c GPL-2.0-or-later
//@ lines 1491-1603
static int ep_poll_callback(wait_queue_entry_t *wait, unsigned mode, int sync, void *key)
{
//@ fold 1493-1498 Find the watched file and the epoll instance that this entry belongs to
	int pwake = 0;
	struct epitem *epi = ep_item_from_wait(wait);
	struct eventpoll *ep = epi->ep;
	__poll_t pollflags = key_to_poll(key);
	unsigned long flags;
	int ewake = 0;
//@ end

	spin_lock_irqsave(&ep->lock, flags);
//@ drop 1501-1501 comments
//@ fold 1502-1512 Busy polling, and descriptors disabled by EPOLLONESHOT
	ep_set_busy_poll_napi_id(epi);

	/*
	 * If the event mask does not contain any poll(2) event, we consider the
	 * descriptor to be disabled. This condition is likely the effect of the
	 * EPOLLONESHOT bit that disables the descriptor when an event is received,
	 * until the next EPOLL_CTL_MOD will be issued.
	 */
	if (!(epi->event.events & ~EP_PRIVATE_BITS))
		goto out_unlock;

//@ end
//@ drop 1513-1518 comments
	if (pollflags && !(pollflags & epi->event.events))
		goto out_unlock;
//@ drop 1521-1527 comments
//@ fold 1528-1533 While epoll_wait copies events out, put the file on an overflow list
	if (ep_is_scanning(ep)) {
		if (!epi_on_ovflist(epi)) {
			epi->ovflist_next = READ_ONCE(ep->ovflist);
			WRITE_ONCE(ep->ovflist, epi);
			ep_pm_stay_awake_rcu(epi);
		}
//@ end
	} else if (!ep_is_linked(epi)) {
//@ drop 1535-1535 comments
		list_add_tail(&epi->rdllink, &ep->rdllist);
		ep_pm_stay_awake_rcu(epi);
	}
//@ drop 1539-1543 comments
	if (waitqueue_active(&ep->wq)) {
//@ fold 1545-1560 With EPOLLEXCLUSIVE, note whether a thread is woken for this event
		if ((epi->event.events & EPOLLEXCLUSIVE) &&
					!(pollflags & POLLFREE)) {
			switch (pollflags & EPOLLINOUT_BITS) {
			case EPOLLIN:
				if (epi->event.events & EPOLLIN)
					ewake = 1;
				break;
			case EPOLLOUT:
				if (epi->event.events & EPOLLOUT)
					ewake = 1;
				break;
			case 0:
				ewake = 1;
				break;
			}
		}
//@ end
		if (sync)
			wake_up_sync(&ep->wq);
		else
			wake_up(&ep->wq);
	}
//@ fold 1566-1567 Note that another epoll instance is watching this one
	if (waitqueue_active(&ep->poll_wait))
		pwake++;
//@ end

out_unlock:
	spin_unlock_irqrestore(&ep->lock, flags);

//@ fold 1572-1601 Wake that instance, and detach if the file is going away
	/* We have to call this outside the lock */
	if (pwake)
		ep_poll_safewake(ep, epi, pollflags & EPOLL_URING_WAKE);

	if (!(epi->event.events & EPOLLEXCLUSIVE))
		ewake = 1;

	if (pollflags & POLLFREE) {
		/*
		 * POLLFREE handshake, release side; see "POLLFREE handshake"
		 * at the top of this file.
		 *
		 * Unlink our wait entry with list_del_init rather than
		 * __remove_wait_queue: a concurrent ep_remove_wait_queue()
		 * that already loaded a non-NULL whead may still call
		 * remove_wait_queue() after us, and list_del_init() tolerates
		 * the second delete.
		 *
		 * smp_store_release(&whead, NULL) publishes the teardown to
		 * ep_remove_wait_queue()'s smp_load_acquire(). Before this
		 * store, a racing ep_clear_and_put() / ep_remove() reaches
		 * ep_remove_wait_queue() which sees whead != NULL and takes
		 * whead->lock -- the same lock held by our caller, so it
		 * serializes behind us. Once whead is zeroed, nothing else
		 * protects ep / epi / wait.
		 */
		list_del_init(&wait->entry);
		smp_store_release(&ep_pwq_from_wait(wait)->whead, NULL);
	}

//@ end
	return ewake;
}
