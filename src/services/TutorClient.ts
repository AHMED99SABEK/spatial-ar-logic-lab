/**
 * TutorClient — Member 4 (stub). Contract: POST /api/tutor with a validated
 * TutorRequest; never sends camera frames or raw landmarks (SDD 9.3).
 * Timeout + local fallback behavior to be implemented by Member 4.
 */

import type { TutorRequest, TutorResponse } from "../types/tutor";

export const TUTOR_REQUEST_TIMEOUT_MS = 8000;

export async function requestTutorExplanation(
  request: TutorRequest
): Promise<TutorResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TUTOR_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch("/api/tutor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      signal: controller.signal,
    });
    if (!response.ok) {
      return { reply: "", error: `tutor-http-${response.status}` };
    }
    return (await response.json()) as TutorResponse;
  } catch (err) {
    const reason = err instanceof DOMException && err.name === "AbortError" ? "timeout" : "network";
    return { reply: "", error: `tutor-${reason}` };
  } finally {
    clearTimeout(timer);
  }
}
