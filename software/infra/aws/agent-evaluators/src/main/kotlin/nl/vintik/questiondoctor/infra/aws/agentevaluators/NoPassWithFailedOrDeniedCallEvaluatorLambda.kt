package nl.vintik.questiondoctor.infra.aws.agentevaluators

import nl.vintik.questiondoctor.infra.aws.agentevaluators.evaluators.NoPassWithFailedOrDeniedCallEvaluator
import nl.vintik.questiondoctor.infra.aws.agentevaluators.lambda.EvaluatorLambda

/** Lambda entry point for the no-pass-with-failed-or-denied-call code-based evaluator (SESSION level). */
class NoPassWithFailedOrDeniedCallEvaluatorLambda : EvaluatorLambda(NoPassWithFailedOrDeniedCallEvaluator())
