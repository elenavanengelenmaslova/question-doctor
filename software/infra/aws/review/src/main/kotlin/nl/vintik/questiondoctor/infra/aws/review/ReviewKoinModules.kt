package nl.vintik.questiondoctor.infra.aws.review

import nl.vintik.questiondoctor.application.port.AiReviewPort
import nl.vintik.questiondoctor.infra.aws.core.config.Environment
import org.koin.core.module.Module
import org.koin.dsl.module

/**
 * Binds the AiReviewPort to the Bedrock-backed adapter. Server-owned AI parameters (model id, kill
 * switch) are read from [Environment] here — the caller never supplies them.
 */
val reviewModule: Module = module {
    single { PromptBuilderService() }
    single<AiReviewPort> {
        BedrockReviewAdapter(
            promptBuilder = get(),
            modelId = Environment.bedrockModelId,
            aiReviewEnabled = Environment.aiReviewEnabled,
        )
    }
}
