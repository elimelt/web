//@ from postgres/postgres REL_18_7 src/backend/utils/time/snapmgr.c PostgreSQL
//@ lines 1904-1999
bool
XidInMVCCSnapshot(TransactionId xid, Snapshot snapshot)
{
//@ drop 1907-1914 comments
	/* Any xid < xmin is not in-progress */
	if (TransactionIdPrecedes(xid, snapshot->xmin))
		return false;
	/* Any xid >= xmax is in-progress */
	if (TransactionIdFollowsOrEquals(xid, snapshot->xmax))
		return true;
//@ drop 1921-1925 comments
	if (!snapshot->takenDuringRecovery)
	{
//@ drop 1928-1934 comments
//@ fold 1935-1958 Look among the running subtransactions, or go to the parent transaction
		if (!snapshot->suboverflowed)
		{
			/* we have full data, so search subxip */
			if (pg_lfind32(xid, snapshot->subxip, snapshot->subxcnt))
				return true;

			/* not there, fall through to search xip[] */
		}
		else
		{
			/*
			 * Snapshot overflowed, so convert xid to top-level.  This is safe
			 * because we eliminated too-old XIDs above.
			 */
			xid = SubTransGetTopmostTransaction(xid);

			/*
			 * If xid was indeed a subxact, we might now have an xid < xmin,
			 * so recheck to avoid an array scan.  No point in rechecking
			 * xmax.
			 */
			if (TransactionIdPrecedes(xid, snapshot->xmin))
				return false;
		}
//@ end
//@ drop 1959-1959 comments
		if (pg_lfind32(xid, snapshot->xip, snapshot->xcnt))
			return true;
	}
//@ fold 1963-1996 The same on a standby server
	else
	{
		/*
		 * In recovery we store all xids in the subxip array because it is by
		 * far the bigger array, and we mostly don't know which xids are
		 * top-level and which are subxacts. The xip array is empty.
		 *
		 * We start by searching subtrans, if we overflowed.
		 */
		if (snapshot->suboverflowed)
		{
			/*
			 * Snapshot overflowed, so convert xid to top-level.  This is safe
			 * because we eliminated too-old XIDs above.
			 */
			xid = SubTransGetTopmostTransaction(xid);

			/*
			 * If xid was indeed a subxact, we might now have an xid < xmin,
			 * so recheck to avoid an array scan.  No point in rechecking
			 * xmax.
			 */
			if (TransactionIdPrecedes(xid, snapshot->xmin))
				return false;
		}

		/*
		 * We now have either a top-level xid higher than xmin or an
		 * indeterminate xid. We don't know whether it's top level or subxact
		 * but it doesn't matter. If it's present, the xid is visible.
		 */
		if (pg_lfind32(xid, snapshot->subxip, snapshot->subxcnt))
			return true;
	}
//@ end
//@ drop 1997-1997 comments
	return false;
}
