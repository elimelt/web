//@ from torvalds/linux v7.4 io_uring/io_uring.c GPL-2.0
//@ lines 1852-1976
static int io_init_req(struct io_ring_ctx *ctx, struct io_kiocb *req,
		       const struct io_uring_sqe *sqe, unsigned int *left)
//@ drop 1854-1854 an annotation for the lock checker
{
//@ fold 1856-1860 Variables
	const struct io_issue_def *def;
	unsigned int sqe_flags;
	int personality;

	req->ctx = ctx;
//@ end
	req->opcode = READ_ONCE(sqe->opcode);
//@ drop 1862-1862 comments
//@ fold 1863-1869 Copy the flags and the tag for the result, clear the rest
	sqe_flags = READ_ONCE(sqe->flags);
	req->flags = (__force io_req_flags_t) sqe_flags;
	req->cqe.user_data = READ_ONCE(sqe->user_data);
	req->file = NULL;
	req->tctx = current->io_uring;
	req->cancel_seq_set = false;
	req->async_data = NULL;
//@ end
//@ drop 1870-1870 comments
	if (unlikely(req->opcode >= IORING_OP_LAST)) {
		req->opcode = 0;
		return io_init_fail_req(req, -EINVAL);
	}
//@ fold 1875-1875 Clamp the index again, against speculative execution
	req->opcode = array_index_nospec(req->opcode, IORING_OP_LAST);
//@ end
//@ drop 1876-1876 comments
	def = &io_issue_defs[req->opcode];
//@ fold 1878-1957 Check the flags against the operation, prepare for batching
	if (def->is_128 && !(ctx->flags & IORING_SETUP_SQE128)) {
		/*
		 * A 128b op on a non-128b SQ requires mixed SQE support as
		 * well as 2 contiguous entries.
		 */
		if (!(ctx->flags & IORING_SETUP_SQE_MIXED) ||
		    (unsigned)(sqe - ctx->sq_sqes) >= ctx->sq_entries - 1)
			return io_init_fail_req(req, -EINVAL);
		if (*left >= 2) {
			/*
			 * A 128b operation on a mixed SQ uses two entries, so
			 * we have to increment the head and cached refs, and
			 * decrement what's left.
			 */
			current->io_uring->cached_refs++;
			(*left)--;
		} else if (!(ctx->flags & IORING_SETUP_SQPOLL) ||
			   !__io_sqring_entries(ctx)) {
			return io_init_fail_req(req, -EINVAL);
		}
		/*
		 * else: the SQPOLL thread caps the number of entries it submits
		 * in one go, which is none of the application's business. Take
		 * the 2nd entry on top.
		 */
		ctx->cached_sq_head++;
	}

	if (unlikely(sqe_flags & ~SQE_COMMON_FLAGS)) {
		/* enforce forwards compatibility on users */
		if (sqe_flags & ~SQE_VALID_FLAGS)
			return io_init_fail_req(req, -EINVAL);
		if (sqe_flags & IOSQE_BUFFER_SELECT) {
			if (!def->buffer_select)
				return io_init_fail_req(req, -EOPNOTSUPP);
			req->buf_index = READ_ONCE(sqe->buf_group);
		}
		if (sqe_flags & IOSQE_CQE_SKIP_SUCCESS)
			ctx->int_flags |= IO_RING_F_DRAIN_DISABLED;
		if (sqe_flags & IOSQE_IO_DRAIN) {
			if (ctx->int_flags & IO_RING_F_DRAIN_DISABLED)
				return io_init_fail_req(req, -EOPNOTSUPP);
			io_init_drain(ctx);
		}
	}
	if (unlikely(ctx->int_flags & (IO_RING_F_OP_RESTRICTED | IO_RING_F_DRAIN_ACTIVE | IO_RING_F_DRAIN_NEXT))) {
		if (!io_check_restriction(&ctx->restrictions, req->opcode,
					  sqe_flags))
			return io_init_fail_req(req, -EACCES);
		/* knock it to the slow queue path, will be drained there */
		if (ctx->int_flags & IO_RING_F_DRAIN_ACTIVE)
			req->flags |= REQ_F_FORCE_ASYNC;
		/* if there is no link, we're at "next" request and need to drain */
		if (unlikely(ctx->int_flags & IO_RING_F_DRAIN_NEXT) && !ctx->submit_state.link.head) {
			ctx->int_flags &= ~IO_RING_F_DRAIN_NEXT;
			ctx->int_flags |= IO_RING_F_DRAIN_ACTIVE;
			req->flags |= REQ_F_IO_DRAIN | REQ_F_FORCE_ASYNC;
		}
	}

	if (!def->ioprio && sqe->ioprio)
		return io_init_fail_req(req, -EINVAL);
	if (!def->iopoll && (ctx->flags & IORING_SETUP_IOPOLL))
		return io_init_fail_req(req, -EINVAL);

	if (def->needs_file) {
		struct io_submit_state *state = &ctx->submit_state;

		req->cqe.fd = READ_ONCE(sqe->fd);

		/*
		 * Plug now if we have more than 2 IO left after this, and the
		 * target is potentially a read/write to block based storage.
		 */
		if (state->need_plug && def->plug) {
			state->plug_started = true;
			state->need_plug = false;
			blk_start_plug_nr_ios(&state->plug, state->submit_nr);
		}
	}
//@ end
//@ drop 1958-1958 comments
//@ fold 1959-1973 Use other credentials if the entry asks for them
	personality = READ_ONCE(sqe->personality);
	if (personality) {
		int ret;

		req->creds = xa_load(&ctx->personalities, personality);
		if (!req->creds)
			return io_init_fail_req(req, -EINVAL);
		get_cred(req->creds);
		ret = security_uring_override_creds(req->creds);
		if (ret) {
			put_cred(req->creds);
			return io_init_fail_req(req, ret);
		}
		req->flags |= REQ_F_CREDS;
	}
//@ end
//@ drop 1974-1974 comments
	return def->prep(req, sqe);
}
//@ lines 1496-1527
static inline int __io_issue_sqe(struct io_kiocb *req,
				 unsigned int issue_flags,
				 const struct io_issue_def *def)
{
//@ fold 1500-1512 Switch credentials, prepare a timeout, inform the audit log
	const struct cred *creds = NULL;
	struct io_kiocb *link = NULL;
	int ret;

	if (unlikely(req->flags & REQ_ISSUE_SLOW_FLAGS)) {
		if ((req->flags & REQ_F_CREDS) && req->creds != current_cred())
			creds = override_creds(req->creds);
		if (req->flags & REQ_F_ARM_LTIMEOUT)
			link = __io_prep_linked_timeout(req);
	}

	if (!def->audit_skip)
		audit_uring_entry(req->opcode);
//@ end
//@ drop 1513-1513 comments
	ret = def->issue(req, issue_flags);
//@ drop 1515-1515 comments
//@ fold 1516-1524 Log the result, restore the credentials, start the timeout
	if (!def->audit_skip)
		audit_uring_exit(!ret, ret);

	if (unlikely(creds || link)) {
		if (creds)
			revert_creds(creds);
		if (link)
			io_queue_linked_timeout(link);
	}
//@ end
//@ drop 1525-1525 comments
	return ret;
}
