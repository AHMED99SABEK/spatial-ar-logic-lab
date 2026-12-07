/**
 * tutorValidation — Member 4. Runtime validation and normalization for the
 * frozen TutorRequest/TutorResponse contracts (src/types/tutor.ts).
 *
 * Used by BOTH the browser TutorClient and the Cloudflare Worker route, so
 * this module must stay pure: no DOM, no fetch, no Worker APIs.
 *
 * Normalization rules (applied identically on client and server):
 *  - userMessage is trimmed and truncated to TUTOR_USER_MESSAGE_MAX_CHARS.
 *  - recentMistake is trimmed and truncated to TUTOR_RECENT_MISTAKE_MAX_CHARS.
 *  - unknown fields are rejected (the frozen contract is closed).
 *  - circuit output bits are NEVER recomputed or cross-checked here —
 *    evaluateCircuit is the only authority and the tutor only consumes
 *    application-computed outputs (INTEGRATION_CONTRACTS.md).
 */

import type { AnyTutorRequest, TutorRequest, TutorResponse } from "../types/tutor";
import { validateFreeLabTutorRequest } from "../freeLab/tutor/request";

export const TUTOR_USER_MESSAGE_MAX_CHARS = 500;
export const TUTOR_RECENT_MISTAKE_MAX_CHARS = 100;
export const TUTOR_MAX_REPLY_CHARS = 2000;

const LANGUAGES: ReadonlySet<string> = new Set(["en", "ms"]);
const INTENTS: ReadonlySet<string> = new Set(["explain-state", "placement-hint", "step-help", "user-question"]);
/** objectiveId values are the store's LessonPhase strings (frozen store contract). */
const OBJECTIVE_IDS: ReadonlySet<string> = new Set(["place-and", "place-xor", "run-tests", "complete"]);

/** Exactly the fields of the frozen TutorRequest — anything else is rejected. */
const KNOWN_FIELDS = new Set([
  "language",
  "intent",
  "objectiveId",
  "gate1",
  "gate2",
  "inputA",
  "inputB",
  "andOutput",
  "finalOutput",
  "recentMistake",
  "userMessage",
]);

export type TutorRequestValidation =
  | { ok: true; value: TutorRequest }
  | { ok: false; error: string };

export type TutorResponseValidation =
  | { ok: true; value: TutorResponse }
  | { ok: false; error: string };

/**
 * Validates and normalizes a TutorRequest. Returns a defensive copy — the
 * input object is never mutated or returned by reference.
 */
export function validateTutorRequest(input: unknown): TutorRequestValidation {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, error: "invalid-body" };
  }
  const raw = input as Record<string, unknown>;

  for (const key of Object.keys(raw)) {
    if (!KNOWN_FIELDS.has(key)) {
      return { ok: false, error: "unsupported-field" };
    }
  }

  const { language, intent, objectiveId, gate1, gate2 } = raw;
  const { inputA, inputB, andOutput, finalOutput } = raw;

  if (typeof language !== "string" || !LANGUAGES.has(language)) {
    return { ok: false, error: "invalid-language" };
  }
  if (typeof intent !== "string" || !INTENTS.has(intent)) {
    return { ok: false, error: "invalid-intent" };
  }
  if (typeof objectiveId !== "string" || !OBJECTIVE_IDS.has(objectiveId)) {
    return { ok: false, error: "invalid-objective-id" };
  }  // Frozen contract types: gate1 is "AND" | null, gate2 is "XOR" | null.
  if (gate1 !== "AND" && gate1 !== null) {
    return { ok: false, error: "invalid-gate1" };
  }
  if (gate2 !== "XOR" && gate2 !== null) {
    return { ok: false, error: "invalid-gate2" };
  }

  const bitFields: Array<[string, unknown]> = [
    ["input-a", inputA],
    ["input-b", inputB],
    ["and-output", andOutput],
    ["final-output", finalOutput],
  ];
  for (const [name, value] of bitFields) {
    if (value !== 0 && value !== 1) {
      return { ok: false, error: `invalid-${name}` };
    }
  }

  const userMessage = normalizeOptionalText(raw.userMessage, TUTOR_USER_MESSAGE_MAX_CHARS);
  if (userMessage === INVALID_TEXT) {
    return { ok: false, error: "invalid-user-message" };
  }
  const recentMistake = normalizeOptionalText(raw.recentMistake, TUTOR_RECENT_MISTAKE_MAX_CHARS);
  if (recentMistake === INVALID_TEXT) {
    return { ok: false, error: "invalid-recent-mistake" };
  }

  return {
    ok: true,
    value: {
      language: language as TutorRequest["language"],
      intent: intent as TutorRequest["intent"],
      objectiveId,
      gate1,
      gate2,
      inputA: inputA as 0 | 1,
      inputB: inputB as 0 | 1,
      andOutput: andOutput as 0 | 1,
      finalOutput: finalOutput as 0 | 1,
      ...(recentMistake !== undefined ? { recentMistake } : {}),
      ...(userMessage !== undefined ? { userMessage } : {}),
    },
  };
}

export type AnyTutorRequestValidation = { ok: true; value: AnyTutorRequest } | { ok: false; error: string };

/**
 * D039: validates either request variant. A body with a `lab` field is a
 * Free Lab request (strict nested validation in src/freeLab/tutor); any
 * other body goes through the unchanged Guided Lab validator above, so
 * existing Guided Lab clients and error codes are unaffected.
 */
export function validateAnyTutorRequest(input: unknown): AnyTutorRequestValidation {
  if (typeof input === "object" && input !== null && !Array.isArray(input) && Object.prototype.hasOwnProperty.call(input, "lab")) {
    return validateFreeLabTutorRequest(input);
  }
  return validateTutorRequest(input);
}

/** Validates a TutorResponse coming back from the Worker. */
export function validateTutorResponse(input: unknown): TutorResponseValidation {
  if (typeof input !== "object" || input === null) {
    return { ok: false, error: "invalid-response" };
  }
  const raw = input as Record<string, unknown>;
  if (typeof raw.reply !== "string" || raw.reply.trim().length === 0) {
    return { ok: false, error: "invalid-reply" };
  }
  if (raw.reply.length > TUTOR_MAX_REPLY_CHARS) {
    return { ok: false, error: "reply-too-long" };
  }
  if (raw.model !== undefined && typeof raw.model !== "string") {
    return { ok: false, error: "invalid-model" };
  }
  if (raw.error !== undefined && typeof raw.error !== "string") {
    return { ok: false, error: "invalid-error" };
  }
  return {
    ok: true,
    value: {
      reply: raw.reply,
      ...(raw.model !== undefined ? { model: raw.model } : {}),
      ...(raw.error !== undefined ? { error: raw.error } : {}),
    },
  };
}

/**
 * Trim + truncate an optional string field. Returns undefined for undefined
 * input, the normalized string for valid string input, and the sentinel
 * INVALID_TEXT for non-string input (mapped by callers to a rejection).
 */
const INVALID_TEXT = Symbol("invalid-text");

function normalizeOptionalText(value: unknown, maxChars: number): string | typeof INVALID_TEXT | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") return INVALID_TEXT;
  const trimmed = value.trim();
  if (trimmed.length === 0) return undefined;
  return trimmed.slice(0, maxChars);
}
