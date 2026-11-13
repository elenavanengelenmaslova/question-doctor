package nl.vintik.questiondoctor.infra.aws.review

import io.github.oshai.kotlinlogging.KotlinLogging
import nl.vintik.questiondoctor.application.port.AiReviewPort
import nl.vintik.questiondoctor.domain.model.Assessment
import nl.vintik.questiondoctor.domain.model.EvidenceBasis
import nl.vintik.questiondoctor.domain.model.QuestionUnderReview
import nl.vintik.questiondoctor.domain.model.ReviewDimension
import nl.vintik.questiondoctor.domain.model.Verdict

private val logger = KotlinLogging.logger {}

/**
 * [AiReviewPort] implementation backed by Amazon Bedrock with structured review prompts (Stage 1).
 *
 * This is the Stage-1 skeleton: the structure (per-dimension prompt, Bedrock call, schema-validated
 * parse, fail-safe fallback) is in place; the Bedrock invocation and output parsing are marked TODO.
 *
 * @param aiReviewEnabled kill switch — when false, every dimension returns a safe fallback.
 */
class BedrockReviewAdapter(
    private val promptBuilder: PromptBuilderService,
    private val modelId: String,
    private val aiReviewEnabled: Boolean,
) : AiReviewPort {

    override suspend fun assess(dimension: ReviewDimension, question: QuestionUnderReview): Assessment {
        if (!aiReviewEnabled) {
            logger.warn { "AI review disabled by kill switch; returning fallback for $dimension" }
            return insufficientBasis(dimension, "AI review is currently disabled.")
        }

        return runCatching {
            @Suppress("UNUSED_VARIABLE")
            val systemPrompt = promptBuilder.loadSystemPrompt()
            @Suppress("UNUSED_VARIABLE")
            val userPrompt = promptBuilder.buildDimensionPrompt(dimension, question)

            // TODO(stage-1): invoke Bedrock ($modelId) with systemPrompt + userPrompt, enforce the
            //   JSON output schema, and map the structured response onto an Assessment. On a
            //   schema-invalid response, retry once with error feedback (bounded self-correction).
            error("Bedrock review not yet implemented")
        }.getOrElse { throwable ->
            logger.error(throwable) { "Bedrock review failed for $dimension" }
            insufficientBasis(dimension, "The review could not be completed.")
        }
    }

    private fun insufficientBasis(dimension: ReviewDimension, explanation: String): Assessment =
        Assessment(
            dimension = dimension,
            verdict = Verdict.INSUFFICIENT_BASIS,
            explanation = explanation,
            evidenceBasis = EvidenceBasis.INSUFFICIENT_BASIS,
            confidence = null,
        )
}
