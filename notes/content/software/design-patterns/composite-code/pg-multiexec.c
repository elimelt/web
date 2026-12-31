//@ from postgres/postgres REL_18_7 src/backend/executor/execProcnode.c PostgreSQL
//@ lines 506-547
Node *
MultiExecProcNode(PlanState *node)
{
	Node	   *result;
//@ drop 510-510 comments
//@ fold 511-516 Check the stack depth and for a cancelled query, restart if a parameter changed
	check_stack_depth();

	CHECK_FOR_INTERRUPTS();

	if (node->chgParam != NULL) /* something changed */
		ExecReScan(node);		/* let ReScan handle this */
//@ end
//@ drop 517-517 comments
	switch (nodeTag(node))
	{
//@ drop 520-523 comments
//@ fold 524-526 A node that builds a hash table is called this way too
		case T_HashState:
			result = MultiExecHash((HashState *) node);
			break;
//@ end
//@ drop 527-527 comments
		case T_BitmapIndexScanState:
			result = MultiExecBitmapIndexScan((BitmapIndexScanState *) node);
			break;
//@ drop 531-531 comments
		case T_BitmapAndState:
			result = MultiExecBitmapAnd((BitmapAndState *) node);
			break;
//@ drop 535-535 comments
		case T_BitmapOrState:
			result = MultiExecBitmapOr((BitmapOrState *) node);
			break;
//@ drop 539-539 comments
		default:
			elog(ERROR, "unrecognized node type: %d", (int) nodeTag(node));
			result = NULL;
			break;
	}
//@ drop 545-545 comments
	return result;
}
