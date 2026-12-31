//@ from torvalds/linux v7.4 fs/iomap/fiemap.c GPL-2.0
//@ lines 58-89
int iomap_fiemap(struct inode *inode, struct fiemap_extent_info *fi,
		u64 start, u64 len, iomap_iter_next_fn next)
{
//@ fold 61-69 The range to walk, and the previous extent
	struct iomap_iter iter = {
		.inode		= inode,
		.pos		= start,
		.len		= len,
		.flags		= IOMAP_REPORT,
	};
	struct iomap prev = {
		.type		= IOMAP_HOLE,
	};
//@ end
	int ret;

//@ fold 72-74 Check the arguments, write back cached data if asked to
	ret = fiemap_prep(inode, fi, start, &iter.len, 0);
	if (ret)
		return ret;
//@ end
//@ drop 75-75 comments
	while ((ret = iomap_iter(&iter, next)) > 0)
		iter.status = iomap_fiemap_iter(&iter, fi, &prev);

//@ fold 79-87 Report the last extent, or return an error
	/* inode with no (attribute) mapping will give ENOENT */
	if (ret < 0 && ret != -ENOENT)
		return ret;

	if (prev.type != IOMAP_HOLE) {
		ret = iomap_to_fiemap(fi, &prev, FIEMAP_EXTENT_LAST);
		if (ret < 0)
			return ret;
	}
//@ end
	return 0;
}
