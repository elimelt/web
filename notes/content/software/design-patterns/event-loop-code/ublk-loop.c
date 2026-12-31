//@ from torvalds/linux v7.4 tools/testing/selftests/ublk/kublk.c MIT
//@ lines 726-768
static int ublk_reap_events_uring(struct ublk_thread *t)
{
	struct io_uring_cqe *cqe;
	unsigned head;
	int count = 0;
//@ drop 731-731 comments
	io_uring_for_each_cqe(&t->ring, head, cqe) {
		ublk_handle_cqe(t, cqe, NULL);
		count += 1;
	}
	io_uring_cq_advance(&t->ring, count);
//@ drop 737-737 comments
	return count;
}

static int ublk_process_io(struct ublk_thread *t)
{
	int ret, reapped;
//@ drop 744-750 debugging output
	if (ublk_thread_is_done(t))
		return -ENODEV;
//@ drop 753-753 comments
	ret = io_uring_submit_and_wait(&t->ring, 1);
//@ fold 755-759 The same, with a batch of commands to the driver
	if (ublk_thread_batch_io(t)) {
		ublk_batch_prep_commit(t);
		reapped = ublk_reap_events_uring(t);
		ublk_batch_commit_io_cmds(t);
	} else {
//@ end
		reapped = ublk_reap_events_uring(t);
//@ drop 761-766 the end of that branch, debugging output
	return reapped;
}
