//@ from postgres/postgres REL_18_7 src/backend/utils/sort/sortsupport.c PostgreSQL
//@ lines 27-31
typedef struct
{
	FmgrInfo	flinfo;			/* lookup data for comparison function */
	FunctionCallInfoBaseData fcinfo;	/* reusable callinfo structure */
} SortShimExtra;
//@ lines 42-61
static int
comparison_shim(Datum x, Datum y, SortSupport ssup)
{
	SortShimExtra *extra = (SortShimExtra *) ssup->ssup_extra;
	Datum		result;
//@ drop 47-47 comments
	extra->fcinfo.args[0].value = x;
	extra->fcinfo.args[1].value = y;
//@ drop 50-51 comments
	extra->fcinfo.isnull = false;
//@ drop 53-53 comments
	result = FunctionCallInvoke(&extra->fcinfo);
//@ drop 55-56 comments
	if (extra->fcinfo.isnull)
		elog(ERROR, "function %u returned NULL", extra->flinfo.fn_oid);
//@ drop 59-59 comments
	return result;
}
//@ lines 67-86
void
PrepareSortSupportComparisonShim(Oid cmpFunc, SortSupport ssup)
{
	SortShimExtra *extra;
//@ drop 71-71 comments
	extra = (SortShimExtra *) MemoryContextAlloc(ssup->ssup_cxt,
												 SizeForSortShimExtra(2));
//@ drop 74-75 comments
	fmgr_info_cxt(cmpFunc, &extra->flinfo, ssup->ssup_cxt);
//@ drop 77-78 comments
	InitFunctionCallInfoData(extra->fcinfo, &extra->flinfo, 2,
							 ssup->ssup_collation, NULL, NULL);
	extra->fcinfo.args[0].isnull = false;
	extra->fcinfo.args[1].isnull = false;
//@ drop 83-83 comments
	ssup->ssup_extra = extra;
	ssup->comparator = comparison_shim;
}
