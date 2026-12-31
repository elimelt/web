//@ from torvalds/linux v7.4 fs/fuse/dev.c GPL-2.0
//@ lines 713-761
static void request_wait_answer(struct fuse_req *req)
{
	struct fuse_chan *fch = req->chan;
	struct fuse_iqueue *fiq = &fch->iq;
	int err;

	if (!fch->no_interrupt) {
//@ drop 720-720 comments
		err = wait_event_interruptible(req->waitq,
					test_bit(FR_FINISHED, &req->flags));
		if (!err)
			return;

		set_bit(FR_INTERRUPTED, &req->flags);
//@ drop 727-728 memory barrier
		if (test_bit(FR_SENT, &req->flags))
			queue_interrupt(req);
	}
//@ drop 732-732 comments
	if (!test_bit(FR_FORCE, &req->flags)) {
		bool removed;
//@ drop 735-736 comments
		err = wait_event_killable(req->waitq,
					test_bit(FR_FINISHED, &req->flags));
		if (!err)
			return;
//@ drop 741-741 comments
//@ fold 742-745 If the killed program was mounting the file system, end the whole connection
		if (req->args->abort_on_kill) {
			fuse_chan_abort(fch, false);
			goto wait_for_finish;
		}
//@ end
//@ drop 746-746 comments
//@ fold 747-750 Take the request off the queue if the process hasn't read it
		if (test_bit(FR_URING, &req->flags))
			removed = fuse_uring_remove_pending_req(req);
		else
			removed = fuse_remove_pending_req(req, &fiq->lock);
//@ end
		if (removed)
			return;
	}
//@ drop 754-754 comments
wait_for_finish:
//@ drop 756-759 comments
	wait_event(req->waitq, test_bit(FR_FINISHED, &req->flags));
}
