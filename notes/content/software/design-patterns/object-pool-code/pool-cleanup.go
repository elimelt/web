//@ from golang/go go1.27.5 src/sync/pool.go BSD-3-Clause
//@ lines 258-282
func poolCleanup() {
//@ drop 259-264 comments
	// Drop victim caches from all pools.
	for _, p := range oldPools {
		p.victim = nil
		p.victimSize = 0
	}

	// Move primary cache to victim cache.
	for _, p := range allPools {
		p.victim = p.local
		p.victimSize = p.localSize
		p.local = nil
		p.localSize = 0
	}

//@ drop 279-280 comments
	oldPools, allPools = allPools, nil
}
