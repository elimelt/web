//@ from torvalds/linux v7.4 include/linux/iomap.h GPL-2.0
//@ lines 350-390
static __always_inline int iomap_iter_next(const struct iomap_iter *iter,
		struct iomap *iomap, struct iomap *srcmap,
		iomap_iter_begin_fn begin, iomap_iter_end_fn end)
{
	int ret = 0;

	if (iomap->length) {
		if (end) {
//@ fold 358-366 Compute how much of the mapping was used
			/*
			 * Calculate how far the iter was advanced and the
			 * original length bytes for end().
			 */
			ssize_t advanced = iter->pos - iter->iter_start_pos;
			loff_t len;

			len = iomap_length_trim(iter, iter->iter_start_pos,
					iter->len + advanced);
//@ end
//@ drop 367-367 comments
			ret = end(iter->inode, iter->iter_start_pos, len,
					advanced, iter->flags, iomap);
		}
		ret = iomap_iter_continue(iter, iomap, srcmap, ret);
		if (ret <= 0)
			return ret;
	}

	ret = begin(iter->inode, iter->pos, iter->len, iter->flags, iomap,
			srcmap);

	return ret < 0 ? ret : 1;
}
//@ drop 381-381 comments
#define DEFINE_IOMAP_ITER_NEXT_END(name, begin_fn, end_fn)		\
int name(const struct iomap_iter *iter, struct iomap *iomap,		\
		struct iomap *srcmap)					\
{									\
	return iomap_iter_next(iter, iomap, srcmap, begin_fn, end_fn);	\
}
//@ drop 388-388 comments
#define DEFINE_IOMAP_ITER_NEXT(name, begin_fn)				\
	DEFINE_IOMAP_ITER_NEXT_END(name, begin_fn, NULL)
