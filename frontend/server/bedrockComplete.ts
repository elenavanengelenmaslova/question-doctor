import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";
import type { Complete } from "./narrator.js";

/** One model answer: the text, plus token counts when Bedrock reports them (safe to log; no content). */
export interface ModelAnswer {
  text: string;
  inputTokens?: number;
  outputTokens?: number;
}

/**
 * The narrator's model port. The /api/narrate route depends on this, never on the SDK, so tests
 * inject a fake and never call Bedrock.
 */
export type NarratorModel = (system: string, user: string) => Promise<ModelAnswer>;

/** Server-owned: the same Nova Pro EU inference profile the backend uses (no Marketplace model). */
export const NARRATOR_MODEL_ID = "eu.amazon.nova-pro-v1:0";
/** Enough for MAX_ITEMS short notes rewritten as JSON; one report measured as one call. */
export const NARRATOR_MAX_TOKENS = 4000;
const NARRATOR_TEMPERATURE = 0.7;

/**
 * Bedrock Converse call for the narrator. Server-owned parameters only: the browser never chooses
 * the model, prompt, temperature or token limit. `timeoutMs` bounds the whole call, retries
 * included (one retry at most).
 */
export function bedrockModel(region: string, timeoutMs = 25000, modelId = NARRATOR_MODEL_ID): NarratorModel {
  const client = new BedrockRuntimeClient({ region, credentials: fromNodeProviderChain(), maxAttempts: 2 });
  return async (system, user) => {
    const out = await client.send(
      new ConverseCommand({
        modelId,
        system: [{ text: system }],
        messages: [{ role: "user", content: [{ text: user }] }],
        inferenceConfig: { maxTokens: NARRATOR_MAX_TOKENS, temperature: NARRATOR_TEMPERATURE },
      }),
      { abortSignal: AbortSignal.timeout(timeoutMs) },
    );
    return {
      text: (out.output?.message?.content ?? []).map((c) => c.text ?? "").join(""),
      inputTokens: out.usage?.inputTokens,
      outputTokens: out.usage?.outputTokens,
    };
  };
}

/** Text-only form, for scripts/narrate-sample.mts. */
export function bedrockComplete(region: string, modelId = NARRATOR_MODEL_ID): Complete {
  const model = bedrockModel(region, 60000, modelId);
  return async (system, user) => (await model(system, user)).text;
}
