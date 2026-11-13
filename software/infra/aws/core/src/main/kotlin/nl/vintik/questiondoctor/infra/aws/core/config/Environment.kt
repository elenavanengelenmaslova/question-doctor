package nl.vintik.questiondoctor.infra.aws.core.config

/**
 * Typed access to environment configuration. Kept in core so every module reads config the same way.
 * Values are read per access (not captured at construction) so SnapStart snapshots do not freeze them.
 */
object Environment {

    /** AWS region for the Bedrock client. */
    val region: String get() = env("AWS_REGION", default = "eu-west-1")

    /** Bedrock model ID used for review prompts. Server-owned — never chosen by the caller. */
    val bedrockModelId: String
        get() = env("BEDROCK_REVIEW_MODEL_ID", default = "eu.amazon.nova-pro-v1:0")

    /** Master kill switch for Bedrock-backed review. */
    val aiReviewEnabled: Boolean get() = env("AI_REVIEW_ENABLED", default = "true").toBoolean()

    /** Gate for premium/expensive models. */
    val expensiveModelEnabled: Boolean
        get() = env("EXPENSIVE_MODEL_ENABLED", default = "false").toBoolean()

    private fun env(name: String, default: String): String =
        System.getenv(name)?.takeIf { it.isNotBlank() } ?: default
}
