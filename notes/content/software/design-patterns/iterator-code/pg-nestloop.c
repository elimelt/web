//@ from postgres/postgres REL_18_7 src/backend/executor/nodeNestloop.c PostgreSQL
//@ lines 59-255
static TupleTableSlot *
ExecNestLoop(PlanState *pstate)
{
//@ fold 62-97 Unpack the node, and free the memory used for the previous row
	NestLoopState *node = castNode(NestLoopState, pstate);
	NestLoop   *nl;
	PlanState  *innerPlan;
	PlanState  *outerPlan;
	TupleTableSlot *outerTupleSlot;
	TupleTableSlot *innerTupleSlot;
	ExprState  *joinqual;
	ExprState  *otherqual;
	ExprContext *econtext;
	ListCell   *lc;

	CHECK_FOR_INTERRUPTS();

	/*
	 * get information from the node
	 */
	ENL1_printf("getting info from node");

	nl = (NestLoop *) node->js.ps.plan;
	joinqual = node->js.joinqual;
	otherqual = node->js.ps.qual;
	outerPlan = outerPlanState(node);
	innerPlan = innerPlanState(node);
	econtext = node->js.ps.ps_ExprContext;

	/*
	 * Reset per-tuple memory context to free any expression evaluation
	 * storage allocated in the previous tuple cycle.
	 */
	ResetExprContext(econtext);

	/*
	 * Ok, everything is setup for the join so now loop until we return a
	 * qualifying join tuple.
	 */
	ENL1_printf("entering main loop");
//@ end

	for (;;)
	{
//@ drop 101-104 comments
		if (node->nl_NeedNewOuter)
		{
//@ drop 107-107 debug output
			outerTupleSlot = ExecProcNode(outerPlan);
//@ drop 109-112 comments
			if (TupIsNull(outerTupleSlot))
			{
//@ drop 115-115 debug output
				return NULL;
			}
//@ drop 118-118 comments
//@ drop 119-119 debug output
			econtext->ecxt_outertuple = outerTupleSlot;
			node->nl_NeedNewOuter = false;
			node->nl_MatchedOuter = false;
//@ drop 123-127 comments
//@ fold 128-145 Pass columns of the outer row to the inner plan as parameters
			foreach(lc, nl->nestParams)
			{
				NestLoopParam *nlp = (NestLoopParam *) lfirst(lc);
				int			paramno = nlp->paramno;
				ParamExecData *prm;

				prm = &(econtext->ecxt_param_exec_vals[paramno]);
				/* Param value should be an OUTER_VAR var */
				Assert(IsA(nlp->paramval, Var));
				Assert(nlp->paramval->varno == OUTER_VAR);
				Assert(nlp->paramval->varattno > 0);
				prm->value = slot_getattr(outerTupleSlot,
										  nlp->paramval->varattno,
										  &(prm->isnull));
				/* Flag parameter value as changed */
				innerPlan->chgParam = bms_add_member(innerPlan->chgParam,
													 paramno);
			}
//@ end
//@ drop 146-149 comments
//@ drop 150-150 debug output
			ExecReScan(innerPlan);
		}
//@ drop 153-156 comments
//@ drop 157-157 debug output
//@ drop 158-158 comments
		innerTupleSlot = ExecProcNode(innerPlan);
		econtext->ecxt_innertuple = innerTupleSlot;
//@ drop 161-161 comments
		if (TupIsNull(innerTupleSlot))
		{
//@ drop 164-164 debug output
//@ drop 165-165 comments
			node->nl_NeedNewOuter = true;
//@ drop 167-167 comments
//@ fold 168-195 For a left join or an antijoin, return an unmatched outer row with nulls
			if (!node->nl_MatchedOuter &&
				(node->js.jointype == JOIN_LEFT ||
				 node->js.jointype == JOIN_ANTI))
			{
				/*
				 * We are doing an outer join and there were no join matches
				 * for this outer tuple.  Generate a fake join tuple with
				 * nulls for the inner tuple, and return it if it passes the
				 * non-join quals.
				 */
				econtext->ecxt_innertuple = node->nl_NullInnerTupleSlot;

				ENL1_printf("testing qualification for outer-join tuple");

				if (otherqual == NULL || ExecQual(otherqual, econtext))
				{
					/*
					 * qualification was satisfied so we project and return
					 * the slot containing the result tuple using
					 * ExecProject().
					 */
					ENL1_printf("qualification succeeded, projecting tuple");

					return ExecProject(node->js.ps.ps_ProjInfo);
				}
				else
					InstrCountFiltered2(node, 1);
			}
//@ end
//@ drop 196-199 comments
			continue;
		}

//@ drop 203-210 comments
//@ drop 211-211 debug output
//@ drop 212-212 comments
		if (ExecQual(joinqual, econtext))
		{
			node->nl_MatchedOuter = true;

//@ fold 217-230 Stop at the first match for an antijoin, a semijoin or a unique inner side
			/* In an antijoin, we never return a matched tuple */
			if (node->js.jointype == JOIN_ANTI)
			{
				node->nl_NeedNewOuter = true;
				continue;		/* return to top of loop */
			}

			/*
			 * If we only need to join to the first matching inner tuple, then
			 * consider returning this one, but after that continue with next
			 * outer tuple.
			 */
			if (node->js.single_match)
				node->nl_NeedNewOuter = true;
//@ end
//@ drop 231-231 comments
			if (otherqual == NULL || ExecQual(otherqual, econtext))
			{
//@ drop 234-237 comments
//@ drop 238-238 debug output
//@ drop 239-239 comments
				return ExecProject(node->js.ps.ps_ProjInfo);
			}
//@ fold 242-243 Count the rows that the filter removed
			else
				InstrCountFiltered2(node, 1);
//@ end
		}
//@ fold 245-246 Count the rows that the join condition removed
		else
			InstrCountFiltered1(node, 1);
//@ end
//@ drop 247-250 comments
		ResetExprContext(econtext);
//@ drop 252-252 comments
//@ drop 253-253 debug output
	}
}
