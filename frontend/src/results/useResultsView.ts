import { useMemo } from "react";
import type { InspectionStatusResponse } from "../domain/types";
import { toResultsView, type ResultsView } from "./resultsView";

/**
 * The results view model for the current status response (useInspection's `state.status`). Recomputed
 * only when the response object changes, so a theme switch never reshapes or refetches anything.
 */
export function useResultsView(response: InspectionStatusResponse | undefined): ResultsView | undefined {
  return useMemo(() => (response ? toResultsView(response) : undefined), [response]);
}
