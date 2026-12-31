//@ from postgres/postgres REL_18_7 src/backend/utils/sort/tuplesort.c PostgreSQL
//@ lines 1318-1357
static bool
consider_abort_common(Tuplesortstate *state)
{
//@ fold 1321-1323 Check that the pointers are set
	Assert(state->base.sortKeys[0].abbrev_converter != NULL);
	Assert(state->base.sortKeys[0].abbrev_abort != NULL);
	Assert(state->base.sortKeys[0].abbrev_full_comparator != NULL);
//@ end
//@ drop 1324-1328 comments
	if (state->status == TSS_INITIAL &&
		state->memtupcount >= state->abbrevNext)
	{
		state->abbrevNext *= 2;
//@ drop 1333-1337 comments
		if (!state->base.sortKeys->abbrev_abort(state->memtupcount,
												state->base.sortKeys))
			return false;
//@ drop 1341-1345 comments
		state->base.sortKeys[0].comparator = state->base.sortKeys[0].abbrev_full_comparator;
		state->base.sortKeys[0].abbrev_converter = NULL;
//@ drop 1348-1348 comments
		state->base.sortKeys[0].abbrev_abort = NULL;
		state->base.sortKeys[0].abbrev_full_comparator = NULL;
//@ drop 1351-1352 comments
		return true;
	}
//@ drop 1355-1355 comments
	return false;
}
