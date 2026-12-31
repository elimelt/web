//@ from postgres/postgres REL_18_7 src/backend/nodes/nodeFuncs.c PostgreSQL
//@ lines 2088-2676
bool
expression_tree_walker_impl(Node *node,
							tree_walker_callback walker,
							void *context)
{
//@ drop 2093-2093 a variable for list loops
//@ drop 2094-2102 comments
#define WALK(n) walker((Node *) (n), context)
//@ drop 2104-2104 comments
#define LIST_WALK(l) expression_tree_walker_impl((Node *) (l), walker, context)
//@ drop 2106-2106 comments
//@ fold 2107-2111 Check for a null pointer and for the depth of the stack
	if (node == NULL)
		return false;

	/* Guard against stack overflow due to overly complex expressions */
	check_stack_depth();
//@ end
//@ drop 2112-2112 comments
	switch (nodeTag(node))
	{
//@ fold 2115-2129 Types without children, such as columns and constants
		case T_Var:
		case T_Const:
		case T_Param:
		case T_CaseTestExpr:
		case T_SQLValueFunction:
		case T_CoerceToDomainValue:
		case T_SetToDefault:
		case T_CurrentOfExpr:
		case T_NextValueExpr:
		case T_RangeTblRef:
		case T_SortGroupClause:
		case T_CTESearchClause:
		case T_MergeSupportFunc:
			/* primitive node types with no expression subnodes */
			break;
//@ end
//@ cut 2130-2204 Other types of node
		case T_OpExpr:
//@ drop 2206-2207 two tags with the same structure
			{
				OpExpr	   *expr = (OpExpr *) node;

				if (LIST_WALK(expr->args))
					return true;
			}
			break;
//@ cut 2215-2230 Other types of node
		case T_SubLink:
			{
				SubLink    *sublink = (SubLink *) node;

				if (WALK(sublink->testexpr))
					return true;

//@ drop 2238-2241 comments
				return WALK(sublink->subselect);
			}
			break;
//@ cut 2245-2395 Other types of node
		case T_Query:
//@ drop 2397-2397 comments
			break;
//@ cut 2399-2666 Other types of node
		default:
			elog(ERROR, "unrecognized node type: %d",
				 (int) nodeTag(node));
			break;
	}
//@ drop 2672-2675 the end of a macro
}
