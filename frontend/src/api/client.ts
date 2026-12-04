import type {
  InspectionAcceptedResponse,
  InspectionRequest,
  InspectionStatusResponse,
} from "../domain/types";

/**
 * A request failure: the HTTP call itself did not succeed (4xx/5xx, network, bad JSON).
 * This is never used for an inspection whose status is FAILED: that arrives as HTTP 200 and is a
 * normal InspectionStatusResponse.
 */
export class RequestError extends Error {
  constructor(
    readonly kind:
      "unauthorized" | "rate-limited" | "invalid" | "not-found" | "unavailable" | "network" | "server",
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "RequestError";
  }
}

function kindFor(status: number): RequestError["kind"] {
  if (status === 401 || status === 403) return "unauthorized";
  if (status === 429) return "rate-limited";
  if (status === 400 || status === 413 || status === 415) return "invalid";
  if (status === 404) return "not-found";
  if (status === 503) return "unavailable";
  return "server";
}

async function call<T>(input: string, init: RequestInit, expected: number[]): Promise<T> {
  let response: Response;
  try {
    response = await fetch(input, { ...init, credentials: "same-origin", cache: "no-store" });
  } catch {
    throw new RequestError(
      "network",
      0,
      "The inspection service could not be reached. Check your connection.",
    );
  }
  const text = await response.text();
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = undefined;
  }
  if (!expected.includes(response.status)) {
    const message =
      body &&
      typeof body === "object" &&
      "error" in body &&
      typeof (body as { error: unknown }).error === "string"
        ? (body as { error: string }).error
        : `The request failed (HTTP ${response.status}).`;
    throw new RequestError(kindFor(response.status), response.status, message);
  }
  if (body === undefined)
    throw new RequestError("server", response.status, "The service returned an unreadable answer.");
  return body as T;
}

export interface InspectionClient {
  start(request: InspectionRequest): Promise<InspectionAcceptedResponse>;
  get(inspectionId: string, signal?: AbortSignal): Promise<InspectionStatusResponse>;
}

/** The one API client every theme uses. It talks only to the same-origin /api proxy. */
export function httpInspectionClient(base = "/api"): InspectionClient {
  return {
    start: (request) =>
      call<InspectionAcceptedResponse>(
        `${base}/inspections`,
        { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(request) },
        [202],
      ),
    get: (inspectionId, signal) =>
      call<InspectionStatusResponse>(
        `${base}/inspections/${encodeURIComponent(inspectionId)}`,
        { method: "GET", signal },
        [200],
      ),
  };
}
