//@ from postgres/postgres REL_18_7 src/backend/utils/adt/uuid.c PostgreSQL
//@ lines 293-324
Datum
uuid_sortsupport(PG_FUNCTION_ARGS)
{
	SortSupport ssup = (SortSupport) PG_GETARG_POINTER(0);
//@ drop 297-297 comments
	ssup->comparator = uuid_fast_cmp;
	ssup->ssup_extra = NULL;
//@ drop 300-300 comments
	if (ssup->abbreviate)
	{
//@ fold 303-313 Allocate the data for estimating the number of distinct keys
		uuid_sortsupport_state *uss;
		MemoryContext oldcontext;

		oldcontext = MemoryContextSwitchTo(ssup->ssup_cxt);

		uss = palloc(sizeof(uuid_sortsupport_state));
		uss->input_count = 0;
		uss->estimating = true;
		initHyperLogLog(&uss->abbr_card, 10);

		ssup->ssup_extra = uss;
//@ end
//@ drop 314-314 comments
		ssup->comparator = ssup_datum_unsigned_cmp;
		ssup->abbrev_converter = uuid_abbrev_convert;
		ssup->abbrev_abort = uuid_abbrev_abort;
		ssup->abbrev_full_comparator = uuid_fast_cmp;
//@ drop 319-319 comments
//@ drop 320-320 end of the allocation
	}
//@ drop 322-322 comments
	PG_RETURN_VOID();
}
