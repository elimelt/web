//@ from torvalds/linux v7.4 fs/fuse/dir.c GPL-2.0
//@ lines 1557-1611
static int fuse_update_get_attr(const struct mnt_idmap *idmap, struct inode *inode,
				struct file *file, struct kstat *stat,
				u32 request_mask, unsigned int flags)
{
//@ fold 1561-1573 Variables, and limits on what can be requested
	struct fuse_inode *fi = get_fuse_inode(inode);
	struct fuse_conn *fc = get_fuse_conn(inode);
	int err = 0;
	bool sync;
	u32 inval_mask = READ_ONCE(fi->inval_mask);
	u32 cache_mask = fuse_get_cache_mask(inode);


	/* FUSE only supports basic stats and possibly btime */
	request_mask &= STATX_BASIC_STATS | STATX_BTIME;
retry:
	if (fc->no_statx)
		request_mask &= STATX_BASIC_STATS;
//@ end
//@ drop 1574-1574 comments
	if (!request_mask)
		sync = false;
	else if (flags & AT_STATX_FORCE_SYNC)
		sync = true;
	else if (flags & AT_STATX_DONT_SYNC)
		sync = false;
	else if (request_mask & inval_mask & ~cache_mask)
		sync = true;
	else
		sync = time_before64(fi->i_time, get_jiffies_64());
//@ drop 1585-1585 comments
	if (sync) {
//@ fold 1587-1588 Discard cached access lists
		forget_all_cached_acls(inode);
		/* Try statx if BTIME is requested */
//@ end
		if (!fc->no_statx && (request_mask & ~STATX_BASIC_STATS)) {
//@ fold 1590-1595 Use a newer message that carries the creation time
			err = fuse_do_statx(idmap, inode, file, stat);
			if (err == -ENOSYS) {
				fc->no_statx = 1;
				err = 0;
				goto retry;
			}
//@ end
		} else {
			err = fuse_do_getattr(idmap, inode, stat, file);
		}
	} else if (stat) {
		generic_fillattr(idmap, request_mask, inode, stat);
//@ fold 1601-1607 Copy the fields that only FUSE keeps
		stat->mode = fi->orig_i_mode;
		stat->ino = fi->orig_ino;
		stat->blksize = 1 << fi->cached_i_blkbits;
		if (test_bit(FUSE_I_BTIME, &fi->state)) {
			stat->btime = fi->i_btime;
			stat->result_mask |= STATX_BTIME;
		}
//@ end
	}
//@ drop 1609-1609 comments
	return err;
}
