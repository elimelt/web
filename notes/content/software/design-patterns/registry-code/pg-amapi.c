//@ from postgres/postgres REL_18_7 src/backend/access/index/amapi.c PostgreSQL
//@ lines 55-107
IndexAmRoutine *
GetIndexAmRoutineByAmId(Oid amoid, bool noerror)
{
	HeapTuple	tuple;
	Form_pg_am	amform;
	regproc		amhandler;
//@ drop 61-62 comments
	tuple = SearchSysCache1(AMOID, ObjectIdGetDatum(amoid));
//@ fold 64-70 No such row
	if (!HeapTupleIsValid(tuple))
	{
		if (noerror)
			return NULL;
		elog(ERROR, "cache lookup failed for access method %u",
			 amoid);
	}
//@ end
	amform = (Form_pg_am) GETSTRUCT(tuple);
//@ drop 72-72 comments
//@ fold 73-85 The row is for a table, not for an index
	/* Check if it's an index access method as opposed to some other AM */
	if (amform->amtype != AMTYPE_INDEX)
	{
		if (noerror)
		{
			ReleaseSysCache(tuple);
			return NULL;
		}
		ereport(ERROR,
				(errcode(ERRCODE_OBJECT_NOT_IN_PREREQUISITE_STATE),
				 errmsg("access method \"%s\" is not of type %s",
						NameStr(amform->amname), "INDEX")));
	}
//@ end
//@ drop 86-86 comments
	amhandler = amform->amhandler;
//@ drop 88-88 comments
//@ fold 89-101 The row has no handler
	/* Complain if handler OID is invalid */
	if (!RegProcedureIsValid(amhandler))
	{
		if (noerror)
		{
			ReleaseSysCache(tuple);
			return NULL;
		}
		ereport(ERROR,
				(errcode(ERRCODE_OBJECT_NOT_IN_PREREQUISITE_STATE),
				 errmsg("index access method \"%s\" does not have a handler",
						NameStr(amform->amname))));
	}
//@ end
//@ drop 102-102 comments
	ReleaseSysCache(tuple);
//@ drop 104-105 comments
	return GetIndexAmRoutine(amhandler);
}
//@ lines 32-46
IndexAmRoutine *
GetIndexAmRoutine(Oid amhandler)
{
	Datum		datum;
	IndexAmRoutine *routine;
//@ drop 37-37 comments
	datum = OidFunctionCall0(amhandler);
	routine = (IndexAmRoutine *) DatumGetPointer(datum);
//@ drop 40-40 comments
//@ fold 41-43 Check that the result is a table for an index
	if (routine == NULL || !IsA(routine, IndexAmRoutine))
		elog(ERROR, "index access method handler function %u did not return an IndexAmRoutine struct",
			 amhandler);
//@ end
//@ drop 44-44 comments
	return routine;
}
