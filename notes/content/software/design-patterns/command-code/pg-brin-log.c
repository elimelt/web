//@ from postgres/postgres REL_18_7 src/backend/access/brin/brin_pageops.c PostgreSQL
//@ lines 178-203
START_CRIT_SECTION();
if (!PageIndexTupleOverwrite(oldpage, oldoff, (Item) unconstify(BrinTuple *, newtup), newsz))
	elog(ERROR, "failed to replace BRIN tuple");
MarkBufferDirty(oldbuf);
//@ drop 182-183 comments
if (RelationNeedsWAL(idxrel))
{
	xl_brin_samepage_update xlrec;
	XLogRecPtr	recptr;
	uint8		info = XLOG_BRIN_SAMEPAGE_UPDATE;
//@ drop 189-189 comments
	xlrec.offnum = oldoff;
//@ drop 191-191 comments
	XLogBeginInsert();
	XLogRegisterData(&xlrec, SizeOfBrinSamepageUpdate);
//@ drop 194-194 comments
	XLogRegisterBuffer(0, oldbuf, REGBUF_STANDARD);
	XLogRegisterBufData(0, newtup, newsz);
//@ drop 197-197 comments
	recptr = XLogInsert(RM_BRIN_ID, info);
//@ drop 199-199 comments
	PageSetLSN(oldpage, recptr);
}
//@ drop 202-202 comments
END_CRIT_SECTION();
