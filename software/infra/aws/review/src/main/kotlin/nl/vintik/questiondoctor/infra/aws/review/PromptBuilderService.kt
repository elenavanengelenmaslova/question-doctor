package nl.vintik.questiondoctor.infra.aws.review

import nl.vintik.questiondoctor.domain.model.QuestionUnderReview
import nl.vintik.questiondoctor.domain.model.ReviewDimension

/**
 * Loads prompt templates from resources and fills them in per dimension.
 *
 * Prompts live under src/main/resources/prompts/ (never hardcoded in Kotlin). Shared instructions
 * (output schema, honesty rules, evidence-basis labelling) live in a single fragment included by every
 * per-dimension template so they cannot drift apart.
 */
class PromptBuilderService {

    fun loadSystemPrompt(): String = loadTemplate("/prompts/system-prompt.txt")

    /** Build the user prompt for one dimension of one question. */
    fun buildDimensionPrompt(dimension: ReviewDimension, question: QuestionUnderReview): String {
        val template = loadTemplate(templatePathFor(dimension))
        val sharedRules = loadTemplate("/prompts/shared/honesty-rules.txt")
        // TODO(stage-1): render question stem/options/context into the template placeholders.
        return template
            .replace("{{SHARED_RULES}}", sharedRules)
            .replace("{{STEM}}", question.stem)
    }

    private fun templatePathFor(dimension: ReviewDimension): String = when (dimension) {
        ReviewDimension.FACTUAL_CORRECTNESS -> "/prompts/factual/assess.txt"
        ReviewDimension.CLARITY_AND_AMBIGUITY -> "/prompts/clarity/assess.txt"
        ReviewDimension.ANSWER_AND_DISTRACTOR_QUALITY -> "/prompts/distractors/assess.txt"
        ReviewDimension.DIFFICULTY_APPROPRIATENESS -> "/prompts/difficulty/assess.txt"
        ReviewDimension.EXAM_STYLE_ALIGNMENT -> "/prompts/style/assess.txt"
        ReviewDimension.LEARNING_OBJECTIVE_ALIGNMENT -> "/prompts/objective/assess.txt"
        ReviewDimension.REFERENCE_MATERIAL_SUPPORT -> "/prompts/reference/assess.txt"
    }

    private fun loadTemplate(resourcePath: String): String {
        val stream = checkNotNull(javaClass.getResourceAsStream(resourcePath)) {
            "Prompt template not found: $resourcePath"
        }
        return stream.use { it.bufferedReader().readText() }
    }
}
