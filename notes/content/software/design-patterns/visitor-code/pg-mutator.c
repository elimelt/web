//@ from postgres/postgres REL_18_7 src/backend/nodes/nodeFuncs.c PostgreSQL
//@ lines 2955-2960
#define FLATCOPY(newnode, node, nodetype)  \
	( (newnode) = (nodetype *) palloc(sizeof(nodetype)), \
	  memcpy((newnode), (node), sizeof(nodetype)) )

#define MUTATE(newfield, oldfield, fieldtype)  \
		( (newfield) = (fieldtype) mutator((Node *) (oldfield), context) )
//@ lines 3115-3124
case T_OpExpr:
	{
		OpExpr	   *expr = (OpExpr *) node;
		OpExpr	   *newnode;

		FLATCOPY(newnode, expr, OpExpr);
		MUTATE(newnode->args, expr->args, List *);
		return (Node *) newnode;
	}
	break;
