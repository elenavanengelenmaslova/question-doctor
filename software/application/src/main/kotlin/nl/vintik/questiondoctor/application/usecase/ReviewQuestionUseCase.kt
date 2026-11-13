package nl.vintik.questiondoctor.application.usecase

import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import nl.vintik.questiondoctor.application.port.AiReviewPort
import nl.vintik.questiondoctor.domain.model.QuestionUnderReview
import nl.vintik.questiondoctor.domain.model.ReviewReport
import nl.vintik.questiondoctor.domain.rule.ApplicableDimensions

/**
 * Orchestrates a full review: resolves the applicable dimensions for the submission's exam context,
 * runs each independently via [AiReviewPort], and assembles a [ReviewReport].
 *
 * Dimensions are independent by design — each is assessed on its own and no verdict drives another.
 */
class ReviewQuestionUseCase(
    private val aiReview: AiReviewPort,
) {
    suspend fun execute(question: QuestionUnderReview): ReviewReport = coroutineScope {
        val dimensions = ApplicableDimensions.forContext(question.examContext)
        val assessments = dimensions
            .map { dimension -> async { aiReview.assess(dimension, question) } }
            .awaitAll()
        ReviewReport(assessments = assessments)
    }
}
