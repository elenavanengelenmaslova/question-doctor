package nl.vintik.questiondoctor.infra.aws.agentevaluators

import nl.vintik.questiondoctor.infra.aws.agentevaluators.evaluators.VerdictEqualsRecomputedEvaluator
import nl.vintik.questiondoctor.infra.aws.agentevaluators.lambda.EvaluatorLambda

/** Lambda entry point for the VerdictEqualsRecomputed code-based evaluator (SESSION level). */
class VerdictEqualsRecomputedEvaluatorLambda : EvaluatorLambda(VerdictEqualsRecomputedEvaluator())
