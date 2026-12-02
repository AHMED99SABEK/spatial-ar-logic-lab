import { describe, expect, it } from "vitest";
import {
  validateTutorRequest,
  validateTutorResponse,
  TUTOR_USER_MESSAGE_MAX_CHARS,
} from "./tutorValidation";
import type { TutorRequest } from "../types/tutor";

const VALID: TutorRequest = {
  language: "en",
  intent: "explain-state",
  objectiveId: "place-and",
  gate1: null,
  gate2: null,
  inputA: 0,
  inputB: 0,
  andOutput: 0,
  finalOutput: 0,
};

describe("validateTutorRequest — happy paths", () => {
  it("accepts a minimal valid request and copies it defensively", () => {
    const result = validateTutorRequest({ ...VALID });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual(VALID);
      expect(result.value).not.toBe(VALID);
    }
  });

  it("accepts and preserves optional fields", () => {
    const result = validateTutorRequest({
      ...VALID,
      recentMistake: "wrong-gate",
      userMessage: "why?",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.recentMistake).toBe("wrong-gate");
      expect(result.value.userMessage).toBe("why?");
    }
  });

  it("drops whitespace-only optional fields", () => {
    const result = validateTutorRequest({ ...VALID, userMessage: "   " });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.userMessage).toBeUndefined();
  });
});

describe("validateTutorRequest — rejections", () => {
  it.each([
    ["non-object", "not-json"],
    ["null", null],
    ["array", [VALID]],
  ])("rejects %s input", (_name, input) => {
    expect(validateTutorRequest(input).ok).toBe(false);
  });

  it.each([
    ["invalid-language", { ...VALID, language: "fr" }],
    ["invalid-intent", { ...VALID, intent: "chit-chat" }],
    ["invalid-objective-id", { ...VALID, objectiveId: "place-or" }],
    ["invalid-gate1", { ...VALID, gate1: "OR" }],
    ["invalid-gate2", { ...VALID, gate2: "AND" }],
    ["invalid-input-a", { ...VALID, inputA: 2 }],
    ["invalid-input-b", { ...VALID, inputB: "1" }],
    ["invalid-and-output", { ...VALID, andOutput: 0.5 }],
    ["invalid-final-output", { ...VALID, finalOutput: null }],
    ["invalid-user-message", { ...VALID, userMessage: 42 }],
    ["invalid-recent-mistake", { ...VALID, recentMistake: true }],
  ])("rejects %s", (expectedError, input) => {
    const result = validateTutorRequest(input);
    expect(result).toEqual({ ok: false, error: expectedError });
  });

  it.each([
    ["unsupported-field", { ...VALID, extra: "no" }],
    ["unsupported-field", { ...VALID, endpoint: "https://evil.example" }],
    ["unsupported-field", { ...VALID, model: "gpt-4" }],
  ])("rejects %s (closed contract: no endpoint/model injection)", (expectedError, input) => {
    const result = validateTutorRequest(input);
    expect(result).toEqual({ ok: false, error: expectedError });
  });
});

describe("validateTutorRequest — normalization", () => {
  it("truncates userMessage to the 500-char cap", () => {
    const result = validateTutorRequest({
      ...VALID,
      userMessage: "x".repeat(TUTOR_USER_MESSAGE_MAX_CHARS + 100),
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.userMessage?.length).toBe(TUTOR_USER_MESSAGE_MAX_CHARS);
    }
  });

  it("trims surrounding whitespace from userMessage", () => {
    const result = validateTutorRequest({ ...VALID, userMessage: "  hello  " });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.userMessage).toBe("hello");
  });
});

describe("validateTutorResponse", () => {
  it("accepts a live-shaped response with model", () => {
    const result = validateTutorResponse({ reply: "Try setting A=1.", model: "confirmed-model" });
    expect(result.ok).toBe(true);
  });

  it("accepts a fallback-shaped response with error", () => {
    const result = validateTutorResponse({ reply: "Offline explanation.", error: "tutor-fallback-timeout" });
    expect(result.ok).toBe(true);
  });

  it.each([
    ["non-object", "nope"],
    ["empty reply", { reply: "" }],
    ["whitespace reply", { reply: "   " }],
    ["non-string reply", { reply: 123 }],
    ["missing reply", { model: "m" }],
    ["reply too long", { reply: "a".repeat(2001) }],
    ["non-string model", { reply: "ok", model: 5 }],
    ["non-string error", { reply: "ok", error: null }],
  ])("rejects %s", (_name, input) => {
    expect(validateTutorResponse(input).ok).toBe(false);
  });
});
