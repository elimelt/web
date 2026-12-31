//@ from torvalds/linux v7.4 io_uring/sync.c GPL-2.0
//@ lines 17-23
struct io_sync {
	struct file			*file;
	loff_t				len;
	loff_t				off;
	int				flags;
	int				mode;
};
//@ lines 53-85
int io_fsync_prep(struct io_kiocb *req, const struct io_uring_sqe *sqe)
{
	struct io_sync *sync = io_kiocb_to_cmd(req, struct io_sync);

//@ fold 57-58 Refuse an entry that sets unused fields
	if (unlikely(sqe->addr || sqe->buf_index || sqe->splice_fd_in))
		return -EINVAL;
//@ end
//@ drop 59-59 comments
	sync->flags = READ_ONCE(sqe->fsync_flags);
//@ fold 61-62 Refuse unknown flags
	if (unlikely(sync->flags & ~IORING_FSYNC_DATASYNC))
		return -EINVAL;
//@ end
//@ drop 63-63 comments
	sync->off = READ_ONCE(sqe->off);
//@ fold 65-66 Refuse a negative offset
	if (sync->off < 0)
		return -EINVAL;
//@ end
	sync->len = READ_ONCE(sqe->len);
	req->flags |= REQ_F_FORCE_ASYNC;
	return 0;
}

int io_fsync(struct io_kiocb *req, unsigned int issue_flags)
{
	struct io_sync *sync = io_kiocb_to_cmd(req, struct io_sync);
	loff_t end = sync->off + sync->len;
	int ret;

//@ drop 78-79 a debugging check
//@ drop 80-80 comments
	ret = vfs_fsync_range(req->file, sync->off, end > 0 ? end : LLONG_MAX,
				sync->flags & IORING_FSYNC_DATASYNC);
	io_req_set_res(req, ret, 0);
	return IOU_COMPLETE;
}
