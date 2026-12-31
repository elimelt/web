//@ from postgres/postgres REL_18_7 src/backend/optimizer/util/clauses.c PostgreSQL
//@ lines 4998-5021
static Node *
substitute_actual_parameters_mutator(Node *node,
									 substitute_actual_parameters_context *context)
{
	if (node == NULL)
		return NULL;
	if (IsA(node, Param))
	{
		Param	   *param = (Param *) node;

//@ fold 5008-5011 Check the kind and the number of the parameter
		if (param->paramkind != PARAM_EXTERN)
			elog(ERROR, "unexpected paramkind: %d", (int) param->paramkind);
		if (param->paramid <= 0 || param->paramid > context->nargs)
			elog(ERROR, "invalid paramid: %d", param->paramid);
//@ end
//@ drop 5012-5013 comments
		context->usecounts[param->paramid - 1]++;
//@ drop 5015-5017 comments
		return list_nth(context->args, param->paramid - 1);
	}
	return expression_tree_mutator(node, substitute_actual_parameters_mutator, context);
}
