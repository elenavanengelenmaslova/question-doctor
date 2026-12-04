package nl.vintik.questiondoctor.agent.application.decision

import net.jqwik.api.Arbitraries
import net.jqwik.api.Arbitrary
import net.jqwik.api.ForAll
import net.jqwik.api.Property
import net.jqwik.api.Provide
import nl.vintik.questiondoctor.agent.domain.model.ProposalId
import nl.vintik.questiondoctor.agent.domain.model.QuestionDigest
import nl.vintik.questiondoctor.application.usecase.ReviewOutcome
import nl.vintik.questiondoctor.domain.model.Assessment
import nl.vintik.questiondoctor.domain.model.EvidenceBasis
import nl.vintik.questiondoctor.domain.model.QuestionFormat
import nl.vintik.questiondoctor.domain.model.QuestionOption
import nl.vintik.questiondoctor.domain.model.QuestionUnderReview
import nl.vintik.questiondoctor.domain.model.ReviewDimension
import nl.vintik.questiondoctor.domain.model.ReviewReport
import nl.vintik.questiondoctor.domain.model.Verdict
import kotlin.test.assertEquals

class FindingsFollowReviewProperty {
    private val original = QuestionUnderReview(
        stem = "Original?",
        options = listOf(QuestionOption("a", "A", true, "why a"), QuestionOption("b", "B", false, "why b")),
        format = QuestionFormat.MULTIPLE_CHOICE,
    )

    /** Each dimension is absent or carries any verdict; a dimension appears at most once. */
    @Provide
    fun reports(): Arbitrary<ReviewReport> {
        val perDimension: List<Arbitrary<Assessment?>> = ReviewDimension.values().map { dimension ->
            Arbitraries.of(*Verdict.values()).injectNull(0.3).map { verdict ->
                verdict?.let {
                    val basis =
                        if (it == Verdict.INSUFFICIENT_BASIS) EvidenceBasis.INSUFFICIENT_BASIS else EvidenceBasis.MODEL_KNOWLEDGE
                    Assessment(dimension, it, "x", evidenceBasis = basis)
                }
            }
        }
        return perDimension
            .fold(Arbitraries.just(emptyList<Assessment>())) { acc, next ->
                acc.flatMap { list -> next.map { item -> if (item == null) list else list + item } }
            }
            .map { ReviewReport(it) }
    }

    /**
     * Property 6: Findings follow the review.
     * **Validates: Requirements 2.7**
     */
    @Property(tries = 200)
    fun `findings hold exactly one unresolved finding per insufficient basis dimension`(
        @ForAll("reports") report: ReviewReport,
    ) {
        val call = ObservedCall(
            ToolResult.Succeeded(ToolName.REVIEW_QUESTION, ToolPayload.Opaque),
            ObservedToolBody.Review(QuestionDigest.of(original), ReviewOutcome.Reviewed(report)),
        )
        val assembled = ReportAssembler.assemble(
            ReportAssembler.Input(
                original = original,
                run = ObservedRun(listOf(call)),
                maxAttempts = 3,
                proposalId = ProposalId("p-1"),
            ),
        )

        val expected = report.assessments
            .filter { it.verdict == Verdict.INSUFFICIENT_BASIS }
            .map { it.dimension }
            .sortedBy { it.ordinal }
        val found = assembled.unresolvedFindings.filter { it.reason == ReportAssembler.INSUFFICIENT_BASIS }
        found.forEach { assertEquals(false, it.resolved) }

        assertEquals(expected, found.mapNotNull { it.dimension }.sortedBy { it.ordinal })
        assertEquals(expected.size, found.size)
    }
}
