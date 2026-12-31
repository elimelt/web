//@ from golang/go go1.27.5 src/database/sql/sql.go BSD-3-Clause
//@ lines 1321-1455
func (db *DB) conn(ctx context.Context, strategy connReuseStrategy) (*driverConn, error) {
	db.mu.Lock()
//@ fold 1323-1334 Stop if the database is closed or the caller's time is up
	if db.closed {
		db.mu.Unlock()
		return nil, errDBClosed
	}
	// Check if the context is expired.
	select {
	default:
	case <-ctx.Done():
		db.mu.Unlock()
		return nil, ctx.Err()
	}
	lifetime := db.maxLifetime
//@ end
//@ drop 1335-1336 comments
	last := len(db.freeConn) - 1
	if strategy == cachedOrNewConn && last >= 0 {
//@ drop 1339-1340 comments
		conn := db.freeConn[last]
		db.freeConn = db.freeConn[:last]
		conn.inUse = true
//@ fold 1344-1349 Close the connection if it is too old
		if conn.expired(lifetime) {
			db.maxLifetimeClosed++
			db.mu.Unlock()
			conn.Close()
			return nil, driver.ErrBadConn
		}
//@ end
		db.mu.Unlock()
//@ drop 1351-1352 comments
//@ fold 1353-1356 Reset the session
		if err := conn.resetSession(ctx); errors.Is(err, driver.ErrBadConn) {
			conn.Close()
			return nil, err
		}
//@ end
//@ drop 1357-1357 comments
		return conn, nil
	}
//@ drop 1360-1362 comments
	if db.maxOpen > 0 && db.numOpen >= db.maxOpen {
//@ drop 1364-1365 comments
		req := make(chan connRequest, 1)
		delHandle := db.connRequests.Add(req)
//@ drop 1368-1368 a statistic
		db.mu.Unlock()
//@ drop 1370-1373 a statistic
		select {
		case <-ctx.Done():
//@ fold 1376-1400 Withdraw the request
			// Remove the connection request and ensure no value has been sent
			// on it after removing.
			db.mu.Lock()
			deleted := db.connRequests.Delete(delHandle)
			db.mu.Unlock()

			db.waitDuration.Add(int64(time.Since(waitStart)))

			// If we failed to delete it, that means either the DB was closed or
			// something else grabbed it and is about to send on it.
			if !deleted {
				// TODO(bradfitz): rather than this best effort select, we
				// should probably start a goroutine to read from req. This best
				// effort select existed before the change to check 'deleted'.
				// But if we know for sure it wasn't deleted and a sender is
				// outstanding, we should probably block on req (in a new
				// goroutine) to get the connection back.
				select {
				default:
				case ret, ok := <-req:
					if ok && ret.conn != nil {
						db.putConn(ret.conn, ret.err, false)
					}
				}
			}
//@ end
			return nil, ctx.Err()
		case ret, ok := <-req:
//@ drop 1403-1404 a statistic
//@ fold 1405-1429 Check the connection that was received
			if !ok {
				return nil, errDBClosed
			}
			// Only check if the connection is expired if the strategy is cachedOrNewConns.
			// If we require a new connection, just re-use the connection without looking
			// at the expiry time. If it is expired, it will be checked when it is placed
			// back into the connection pool.
			// This prioritizes giving a valid connection to a client over the exact connection
			// lifetime, which could expire exactly after this point anyway.
			if strategy == cachedOrNewConn && ret.err == nil && ret.conn.expired(lifetime) {
				db.mu.Lock()
				db.maxLifetimeClosed++
				db.mu.Unlock()
				ret.conn.Close()
				return nil, driver.ErrBadConn
			}
			if ret.conn == nil {
				return nil, ret.err
			}

			// Reset the session if required.
			if err := ret.conn.resetSession(ctx); errors.Is(err, driver.ErrBadConn) {
				ret.conn.Close()
				return nil, err
			}
//@ end
			return ret.conn, ret.err
		}
	}
//@ drop 1433-1433 comments
	db.numOpen++ // optimistically
	db.mu.Unlock()
	ci, err := db.connector.Connect(ctx)
//@ fold 1437-1453 Handle an error, and wrap the new connection
	if err != nil {
		db.mu.Lock()
		db.numOpen-- // correct for earlier optimism
		db.maybeOpenNewConnections()
		db.mu.Unlock()
		return nil, err
	}
	db.mu.Lock()
	dc := &driverConn{
		db:         db,
		createdAt:  time.Now(),
		returnedAt: time.Now(),
		ci:         ci,
		inUse:      true,
	}
	db.addDepLocked(dc, dc)
	db.mu.Unlock()
//@ end
	return dc, nil
}
