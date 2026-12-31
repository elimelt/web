//@ from torvalds/linux v7.4 drivers/md/dm-crypt.c GPL-2.0-only
//@ lines 1842-1886
static int kcryptd_io_read(struct dm_crypt_io *io, gfp_t gfp)
{
	struct crypt_config *cc = io->cc;
	struct bio *clone;

//@ fold 1847-1860 A second attempt after a failed integrity check reads into new pages
	if (io->ctx.aead_recheck) {
		if (!(gfp & __GFP_DIRECT_RECLAIM))
			return 1;
		crypt_inc_pending(io);
		clone = crypt_alloc_buffer(io, io->base_bio->bi_iter.bi_size);
		if (unlikely(!clone)) {
			crypt_dec_pending(io);
			return 1;
		}
		crypt_convert_init(cc, &io->ctx, clone, clone, io->sector);
		io->saved_bi_iter = clone->bi_iter;
		dm_submit_bio_remap(io->base_bio, clone);
		return 0;
	}
//@ end
//@ drop 1861-1867 comments
	clone = bio_alloc_clone(cc->dev->bdev, io->base_bio, gfp, &cc->bs);
	if (!clone)
		return 1;
//@ drop 1871-1871 comments
	clone->bi_iter.bi_sector = cc->start + io->sector;
	clone->bi_private = io;
	clone->bi_end_io = crypt_endio;
//@ drop 1875-1875 comments
	crypt_inc_pending(io);
//@ drop 1877-1877 comments
//@ fold 1878-1882 Make room for integrity data, if the device stores any
	if (dm_crypt_integrity_io_alloc(io, clone)) {
		crypt_dec_pending(io);
		bio_put(clone);
		return 1;
	}
//@ end
//@ drop 1883-1883 comments
	dm_submit_bio_remap(io->base_bio, clone);
	return 0;
}
//@ lines 1809-1838
static void crypt_endio(struct bio *clone)
{
	struct dm_crypt_io *io = clone->bi_private;
	struct crypt_config *cc = io->cc;
	unsigned int rw = bio_data_dir(clone);
	blk_status_t error = clone->bi_status;

//@ fold 1816-1819 The second attempt after a failed integrity check
	if (io->ctx.aead_recheck && !error) {
		kcryptd_queue_crypt(io);
		return;
	}
//@ end
//@ drop 1820-1823 comments
//@ fold 1824-1825 Free the pages that held the encrypted copy
	if (rw == WRITE || io->ctx.aead_recheck)
		crypt_free_buffer_pages(cc, clone);
//@ end
//@ drop 1826-1826 comments
	bio_put(clone);

	if (rw == READ && !error) {
		kcryptd_queue_crypt(io);
		return;
	}
//@ drop 1833-1833 comments
	if (unlikely(error))
		io->error = error;
//@ drop 1836-1836 comments
	crypt_dec_pending(io);
}
