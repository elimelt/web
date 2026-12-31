//@ from torvalds/linux v7.4 mm/page_counter.c GPL-2.0
//@ lines 139-193
bool page_counter_try_charge(struct page_counter *counter,
			     unsigned long nr_pages,
			     struct page_counter **fail)
{
//@ fold 143-145 Variables
	struct page_counter *c;
	bool protection = track_protection(counter);
	bool track_failcnt = counter->track_failcnt;
//@ end
//@ drop 146-146 comments
	for (c = counter; c; c = c->parent) {
		long new;
//@ drop 149-162 comments
		new = atomic_long_add_return(nr_pages, &c->usage);
		if (new > c->max) {
			atomic_long_sub(nr_pages, &c->usage);
//@ drop 166-170 comments
//@ fold 171-172 Count the failure in statistics
			if (track_failcnt)
				data_race(c->failcnt++);
//@ end
			*fail = c;
			goto failed;
		}
//@ fold 176-184 Update guaranteed memory and the highest value so far
		if (protection)
			propagate_protected_usage(c, new);

		/* see comment on page_counter_charge */
		if (new > READ_ONCE(c->local_watermark)) {
			WRITE_ONCE(c->local_watermark, new);
			if (new > READ_ONCE(c->watermark))
				WRITE_ONCE(c->watermark, new);
		}
//@ end
	}
	return true;
//@ drop 187-187 comments
failed:
	for (c = counter; c != *fail; c = c->parent)
		page_counter_cancel(c, nr_pages);

	return false;
}
