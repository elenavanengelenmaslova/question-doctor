package nl.vintik.questiondoctor.infra.aws.agentevaluators

import nl.vintik.questiondoctor.infra.aws.agentevaluators.evaluators.ForeignFetchFailedEvaluator
import nl.vintik.questiondoctor.infra.aws.agentevaluators.lambda.EvaluatorLambda

/** Lambda entry point for the ForeignFetchFailed code-based evaluator (SESSION level). */
class ForeignFetchFailedEvaluatorLambda : EvaluatorLambda(ForeignFetchFailedEvaluator())
