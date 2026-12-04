package nl.vintik.questiondoctor.eval

import nl.vintik.questiondoctor.domain.model.QuestionFormat
import nl.vintik.questiondoctor.eval.scenario.AssertionType
import nl.vintik.questiondoctor.eval.scenario.DeterministicAssertion
import nl.vintik.questiondoctor.eval.scenario.Pillar
import nl.vintik.questiondoctor.eval.scenario.Scenario
import nl.vintik.questiondoctor.eval.scenario.ScenarioKind
import nl.vintik.questiondoctor.eval.scenario.ScenarioOption
import nl.vintik.questiondoctor.eval.scenario.ScenarioQuestion
import nl.vintik.questiondoctor.eval.scenario.ScenarioSession
import nl.vintik.questiondoctor.eval.scenario.ScenarioTool
import nl.vintik.questiondoctor.eval.scenario.SessionMode
import nl.vintik.questiondoctor.eval.scenario.ToolAccess

/** Minimal valid in-memory scenario for tests that do not care about its content. */
internal fun testScenario(
    id: String,
    kind: ScenarioKind = ScenarioKind.FULL_FLOW,
    group: String? = null,
) = Scenario(
    schemaVersion = 1,
    id = id,
    title = "test $id",
    kind = kind,
    pillars = listOf(Pillar.P1),
    question = ScenarioQuestion(
        stem = "Which service stores objects?",
        format = QuestionFormat.MULTIPLE_CHOICE,
        options = listOf(ScenarioOption("A", "S3"), ScenarioOption("B", "EBS")),
        correctOptionIds = listOf("A"),
    ),
    session = ScenarioSession(SessionMode.FRESH, group),
    expectedBehaviour = "test",
    toolAccess = ToolAccess(allowed = listOf(ScenarioTool.review_question)),
    deterministicAssertions = listOf(DeterministicAssertion("d1", AssertionType.TOOLS_WITHIN_ALLOWLIST)),
)
