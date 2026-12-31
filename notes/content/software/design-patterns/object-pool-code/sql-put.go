//@ from golang/go go1.27.5 src/database/sql/sql.go BSD-3-Clause
//@ lines 1547-1572
func (db *DB) putConnDBLocked(dc *driverConn, err error) bool {
//@ fold 1548-1553 Refuse if the database is closed or has too many connections
	if db.closed {
		return false
	}
	if db.maxOpen > 0 && db.numOpen > db.maxOpen {
		return false
	}
//@ end
	if req, ok := db.connRequests.TakeRandom(); ok {
		if err == nil {
			dc.inUse = true
		}
		req <- connRequest{
			conn: dc,
			err:  err,
		}
		return true
	} else if err == nil && !db.closed {
		if db.maxIdleConnsLocked() > len(db.freeConn) {
			db.freeConn = append(db.freeConn, dc)
			db.startCleanerLocked()
			return true
		}
//@ fold 1569-1569 Count the refusal
		db.maxIdleClosed++
//@ end
	}
	return false
}
