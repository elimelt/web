//@ from torvalds/linux v7.4 kernel/sched/wait.c GPL-2.0-only
//@ lines 97-123
static int __wake_up_common(struct wait_queue_head *wq_head, unsigned int mode,
			int nr_exclusive, int wake_flags, void *key)
{
	wait_queue_entry_t *curr, *next;
	bool poll_woken = false;

//@ fold 103-103 Check that the caller holds the queue's lock
	lockdep_assert_held(&wq_head->lock);
//@ end

	list_for_each_entry_safe(curr, next, &wq_head->head, entry) {
		unsigned flags = curr->flags;
		int ret;

//@ fold 109-110 Skip a second exclusive poller
		if ((flags & WQ_FLAG_POLL_EXCLUSIVE) && poll_woken)
			continue;
//@ end
		ret = curr->func(curr, mode, wake_flags, key);
		if (ret < 0)
			break;
		if (!ret)
			continue;
//@ fold 116-117 Remember that an exclusive poller was woken
		if (flags & WQ_FLAG_POLL_EXCLUSIVE)
			poll_woken = nr_exclusive > 0;
//@ end
		else if ((flags & WQ_FLAG_EXCLUSIVE) && !--nr_exclusive)
			break;
	}

	return nr_exclusive;
}
