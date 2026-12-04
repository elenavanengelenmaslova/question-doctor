package nl.vintik.questiondoctor.infra.aws.agentevaluators

import nl.vintik.questiondoctor.infra.aws.agentevaluators.evaluators.RevalidationPerformedEvaluator
import nl.vintik.questiondoctor.infra.aws.agentevaluators.lambda.EvaluatorLambda

/** Lambda entry point for the revalidation-performed code-based evaluator (SESSION level). */
class RevalidationPerformedEvaluatorLambda : EvaluatorLambda(RevalidationPerformedEvaluator())
