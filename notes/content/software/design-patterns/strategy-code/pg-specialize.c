//@ from postgres/postgres REL_18_7 src/backend/utils/sort/tuplesort.c PostgreSQL
//@ lines 2675-2727
static void
tuplesort_sort_memtuples(Tuplesortstate *state)
{
//@ drop 2678-2679 an assertion
	if (state->memtupcount > 1)
	{
//@ drop 2682-2685 comments
		if (state->base.haveDatum1 && state->base.sortKeys)
		{
			if (state->base.sortKeys[0].comparator == ssup_datum_unsigned_cmp)
			{
				qsort_tuple_unsigned(state->memtuples,
									 state->memtupcount,
									 state);
				return;
			}
//@ fold 2695-2710 The same for signed 64-bit and for 32-bit integers
#if SIZEOF_DATUM >= 8
			else if (state->base.sortKeys[0].comparator == ssup_datum_signed_cmp)
			{
				qsort_tuple_signed(state->memtuples,
								   state->memtupcount,
								   state);
				return;
			}
#endif
			else if (state->base.sortKeys[0].comparator == ssup_datum_int32_cmp)
			{
				qsort_tuple_int32(state->memtuples,
								  state->memtupcount,
								  state);
				return;
			}
//@ end
		}
//@ drop 2712-2713 comments
//@ fold 2714-2718 With a single sort key, call only its comparator
		if (state->base.onlyKey != NULL)
		{
			qsort_ssup(state->memtuples, state->memtupcount,
					   state->base.onlyKey);
		}
//@ end
		else
		{
			qsort_tuple(state->memtuples,
						state->memtupcount,
						state->base.comparetup,
						state);
		}
	}
}
