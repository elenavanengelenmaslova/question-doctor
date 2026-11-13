package nl.vintik.questiondoctor.infra.aws.api.handler

import com.amazonaws.services.lambda.runtime.Context
import com.amazonaws.services.lambda.runtime.RequestHandler
import com.amazonaws.services.lambda.runtime.events.APIGatewayProxyRequestEvent
import com.amazonaws.services.lambda.runtime.events.APIGatewayProxyResponseEvent
import io.github.oshai.kotlinlogging.KotlinLogging
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import nl.vintik.questiondoctor.application.usecase.ReviewQuestionUseCase
import nl.vintik.questiondoctor.infra.aws.api.KoinBootstrap
import nl.vintik.questiondoctor.infra.aws.api.dto.ErrorResponse
import nl.vintik.questiondoctor.infra.aws.api.dto.ReviewRequest
import nl.vintik.questiondoctor.infra.aws.api.dto.ReviewResponse
import org.koin.core.component.KoinComponent
import org.koin.core.component.inject

private val logger = KotlinLogging.logger {}

/**
 * API Gateway Lambda handler for POST /review.
 *
 * Maps the request to a [ReviewQuestionUseCase] call and returns a [ReviewResponse]. Does not log the
 * question body or any supplied content (security policy): only identifiers, dimension names, and
 * metrics are safe to log. Errors return a consistent envelope with no internal detail.
 */
class ReviewHandler :
    RequestHandler<APIGatewayProxyRequestEvent, APIGatewayProxyResponseEvent>,
    KoinComponent {

    init {
        KoinBootstrap.init()
    }

    private val reviewQuestion: ReviewQuestionUseCase by inject()

    override fun handleRequest(
        input: APIGatewayProxyRequestEvent,
        context: Context,
    ): APIGatewayProxyResponseEvent {
        val body = input.body
            ?: return respond(400, ErrorResponse("Request body is required."))

        val request = runCatching { json.decodeFromString<ReviewRequest>(body) }
            .getOrElse {
                logger.warn { "Rejected malformed review request" }
                return respond(400, ErrorResponse("Request body is not a valid review request."))
            }

        return runCatching {
            val report = runBlocking { reviewQuestion.execute(request.question) }
            respond(200, ReviewResponse(report))
        }.getOrElse { throwable ->
            logger.error(throwable) { "Review request failed" }
            respond(500, ErrorResponse("The review could not be completed."))
        }
    }

    private inline fun <reified T> respond(status: Int, payload: T): APIGatewayProxyResponseEvent =
        APIGatewayProxyResponseEvent()
            .withStatusCode(status)
            .withHeaders(mapOf("Content-Type" to "application/json"))
            .withBody(json.encodeToString(payload))

    private companion object {
        val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    }
}
