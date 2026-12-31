//@ from postgres/postgres REL_18_7 src/backend/access/brin/brin_xlog.c PostgreSQL
//@ lines 308-336
void
brin_redo(XLogReaderState *record)
{
	uint8		info = XLogRecGetInfo(record) & ~XLR_INFO_MASK;
//@ drop 312-312 comments
	switch (info & XLOG_BRIN_OPMASK)
	{
//@ fold 315-323 Create the index, insert or move an entry
		case XLOG_BRIN_CREATE_INDEX:
			brin_xlog_createidx(record);
			break;
		case XLOG_BRIN_INSERT:
			brin_xlog_insert(record);
			break;
		case XLOG_BRIN_UPDATE:
			brin_xlog_update(record);
			break;
//@ end
		case XLOG_BRIN_SAMEPAGE_UPDATE:
			brin_xlog_samepage_update(record);
			break;
//@ fold 327-332 Extend the index, remove an entry
		case XLOG_BRIN_REVMAP_EXTEND:
			brin_xlog_revmap_extend(record);
			break;
		case XLOG_BRIN_DESUMMARIZE:
			brin_xlog_desummarize_page(record);
			break;
//@ end
		default:
			elog(PANIC, "brin_redo: unknown op code %u", info);
	}
}
//@ lines 169-202
static void
brin_xlog_samepage_update(XLogReaderState *record)
{
	XLogRecPtr	lsn = record->EndRecPtr;
	xl_brin_samepage_update *xlrec;
	Buffer		buffer;
	XLogRedoAction action;
//@ drop 176-176 comments
	xlrec = (xl_brin_samepage_update *) XLogRecGetData(record);
	action = XLogReadBufferForRedo(record, 0, &buffer);
	if (action == BLK_NEEDS_REDO)
	{
//@ fold 181-184 Variables
		Size		tuplen;
		BrinTuple  *brintuple;
		Page		page;
		OffsetNumber offnum;
//@ end
//@ drop 185-185 comments
		brintuple = (BrinTuple *) XLogRecGetBlockData(record, 0, &tuplen);
//@ drop 187-187 comments
		page = (Page) BufferGetPage(buffer);
//@ drop 189-189 comments
		offnum = xlrec->offnum;
//@ drop 191-191 comments
		if (!PageIndexTupleOverwrite(page, offnum, (Item) brintuple, tuplen))
			elog(PANIC, "brin_xlog_samepage_update: failed to replace tuple");
//@ drop 194-194 comments
		PageSetLSN(page, lsn);
		MarkBufferDirty(buffer);
	}
//@ fold 198-199 Release the page
	if (BufferIsValid(buffer))
		UnlockReleaseBuffer(buffer);
//@ end
//@ drop 200-201 comments
}
