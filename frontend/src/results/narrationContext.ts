import { createContext, useContext } from "react";

/**
 * The narrated texts to show, by narrator item id, or `null` for the original wording.
 * Only the `Text` slots that carry a `narrationId` read it, so the question, the options, the
 * corrected question, verdicts, codes and ids can never be replaced (Req 10.3, frontend-design).
 */
export const NarrationContext = createContext<Readonly<Record<string, string>> | null>(null);

export function useNarratedText(narrationId: string | undefined): string | undefined {
  const items = useContext(NarrationContext);
  if (!items || !narrationId || !Object.hasOwn(items, narrationId)) return undefined;
  return items[narrationId];
}
