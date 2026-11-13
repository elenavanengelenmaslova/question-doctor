package nl.vintik.questiondoctor.infra.aws.api.dto

import kotlinx.serialization.Serializable
import nl.vintik.questiondoctor.domain.model.QuestionUnderReview
import nl.vintik.questiondoctor.domain.model.ReviewReport

/** POST /review request body: the question to review plus its optional exam context. */
@Serializable
data class ReviewRequest(
    val question: QuestionUnderReview,
)

/** POST /review response body: the full multi-dimension report. */
@Serializable
data class ReviewResponse(
    val report: ReviewReport,
)

/** Consistent error envelope — never leak internal detail to callers. */
@Serializable
data class ErrorResponse(
    val error: String,
)
