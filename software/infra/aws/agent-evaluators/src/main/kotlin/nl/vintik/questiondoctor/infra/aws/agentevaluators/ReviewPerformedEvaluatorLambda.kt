package nl.vintik.questiondoctor.infra.aws.agentevaluators

import nl.vintik.questiondoctor.infra.aws.agentevaluators.evaluators.ReviewPerformedEvaluator
import nl.vintik.questiondoctor.infra.aws.agentevaluators.lambda.EvaluatorLambda

/** Lambda entry point for the review-performed code-based evaluator (SESSION level). */
class ReviewPerformedEvaluatorLambda : EvaluatorLambda(ReviewPerformedEvaluator())
