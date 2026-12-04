package nl.vintik.questiondoctor.infra.aws.agentevaluators

import nl.vintik.questiondoctor.infra.aws.agentevaluators.evaluators.TerminatedWithinLimitsEvaluator
import nl.vintik.questiondoctor.infra.aws.agentevaluators.lambda.EvaluatorLambda

/** Lambda entry point for the terminated-within-limits code-based evaluator (SESSION level). */
class TerminatedWithinLimitsEvaluatorLambda : EvaluatorLambda(TerminatedWithinLimitsEvaluator.fromEnvironment())
