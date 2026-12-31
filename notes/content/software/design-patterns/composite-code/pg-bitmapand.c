//@ from postgres/postgres REL_18_7 src/backend/executor/nodeBitmapAnd.c PostgreSQL
//@ lines 109-167
Node *
MultiExecBitmapAnd(BitmapAndState *node)
{
//@ fold 112-119 Variables, and start of the time measurement
	PlanState **bitmapplans;
	int			nplans;
	int			i;
	TIDBitmap  *result = NULL;

	/* must provide our own instrumentation support */
	if (node->ps.instrument)
		InstrStartNode(node->ps.instrument);
//@ end
//@ drop 120-123 comments
	bitmapplans = node->bitmapplans;
	nplans = node->nplans;
//@ drop 126-129 comments
	for (i = 0; i < nplans; i++)
	{
		PlanState  *subnode = bitmapplans[i];
		TIDBitmap  *subresult;
//@ drop 134-134 comments
		subresult = (TIDBitmap *) MultiExecProcNode(subnode);
//@ drop 136-136 comments
//@ fold 137-138 Check that the result is a bitmap
		if (!subresult || !IsA(subresult, TIDBitmap))
			elog(ERROR, "unrecognized result from subplan");
//@ end
//@ drop 139-139 comments
		if (result == NULL)
			result = subresult; /* first subplan */
		else
		{
			tbm_intersect(result, subresult);
			tbm_free(subresult);
		}
//@ drop 147-154 comments
		if (tbm_is_empty(result))
			break;
	}
//@ drop 158-158 comments
//@ fold 159-164 Fail if there are no children, and stop the time measurement
	if (result == NULL)
		elog(ERROR, "BitmapAnd doesn't support zero inputs");

	/* must provide our own instrumentation support */
	if (node->ps.instrument)
		InstrStopNode(node->ps.instrument, 0 /* XXX */ );
//@ end
//@ drop 165-165 comments
	return (Node *) result;
}
