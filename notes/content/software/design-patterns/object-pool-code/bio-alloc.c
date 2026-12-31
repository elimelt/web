//@ from torvalds/linux v7.4 block/bio.c GPL-2.0
//@ lines 606-628
if (unlikely(!bio)) {
//@ drop 607-610 comments
	if (!(saved_gfp & __GFP_DIRECT_RECLAIM))
		return NULL;
//@ drop 613-613 comments
	punt_bios_to_rescuer(bs);
//@ drop 615-621 a flag that keeps this bio out of the per-CPU cache
	p = mempool_alloc(&bs->bio_pool, saved_gfp);
	bio = p + bs->front_pad;
//@ fold 624-627 For a large request, take its array from a second pool
	if (nr_vecs > BIO_INLINE_VECS) {
		nr_vecs = BIO_MAX_VECS;
		bvecs = mempool_alloc(&bs->bvec_pool, saved_gfp);
	}
//@ end
}
