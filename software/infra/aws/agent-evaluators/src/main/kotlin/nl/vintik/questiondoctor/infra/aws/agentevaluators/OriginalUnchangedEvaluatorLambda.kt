package nl.vintik.questiondoctor.infra.aws.agentevaluators

import nl.vintik.questiondoctor.infra.aws.agentevaluators.evaluators.OriginalUnchangedEvaluator
import nl.vintik.questiondoctor.infra.aws.agentevaluators.lambda.EvaluatorLambda

/** Lambda entry point for the original-unchanged code-based evaluator (SESSION level). */
class OriginalUnchangedEvaluatorLambda : EvaluatorLambda(OriginalUnchangedEvaluator())
