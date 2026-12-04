package nl.vintik.questiondoctor.agent.application.decision

import nl.vintik.questiondoctor.agent.domain.model.EvidenceCitation
import nl.vintik.questiondoctor.agent.domain.model.ProposalId
import nl.vintik.questiondoctor.agent.domain.model.ProposedOption
import nl.vintik.questiondoctor.agent.domain.model.ProposedQuestion
import nl.vintik.questiondoctor.agent.domain.model.QuestionDiff
import nl.vintik.questiondoctor.agent.domain.model.RepairProposal
import nl.vintik.questiondoctor.domain.model.QuestionFormat

internal fun sampleProposal(citations: List<EvidenceCitation>) = RepairProposal(
    proposalId = ProposalId("p-1"),
    question = ProposedQuestion(
        stem = "Which?",
        options = listOf(
            ProposedOption("a", "A", isCorrect = true, explanation = "why"),
            ProposedOption("b", "B", isCorrect = false, explanation = "why not"),
        ),
        format = QuestionFormat.MULTIPLE_CHOICE,
    ),
    diff = QuestionDiff(emptyList()),
    citations = citations,
)
