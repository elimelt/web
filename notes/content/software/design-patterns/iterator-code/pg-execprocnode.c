//@ from postgres/postgres REL_18_7 src/include/executor/executor.h PostgreSQL
//@ lines 309-316
static inline TupleTableSlot *
ExecProcNode(PlanState *node)
{
	if (node->chgParam != NULL) /* something changed? */
		ExecReScan(node);		/* let ReScan handle this */

	return node->ExecProcNode(node);
}
