import { describe, expect, it } from "vitest";
import { getLocalExplanation } from "./LocalTutor";
import { evaluateCircuit } from "../types/circuit";
import type { TutorRequest } from "../types/tutor";

/**
 * Expected outputs in these tests are the application-computed facts the
 * TutorRequest carries (produced via the authoritative evaluateCircuit, as
 * the app would). The fallback library must EXPLAIN those values, never
 * recalculate or contradict them.
 */

type MakeRequestOverrides = Partial<Omit<TutorRequest, "inputA" | "inputB">> & {
  a?: 0 | 1;
  b?: 0 | 1;
};

function makeRequest(overrides: MakeRequestOverrides = {}): TutorRequest {
  const { a = 1, b = 1, ...rest } = overrides;
  const { andOutput, finalOutput } = evaluateCircuit({ a, b });
  return {
    language: "en",
    intent: "explain-state",
    objectiveId: "run-tests",
    gate1: "AND",
    gate2: "XOR",
    inputA: a,
    inputB: b,
    andOutput,
    finalOutput,
    ...rest,
  };
}

const ALL_INPUT_COMBOS: ReadonlyArray<{ a: 0 | 1; b: 0 | 1 }> = [
  { a: 0, b: 0 },
  { a: 0, b: 1 },
  { a: 1, b: 0 },
  { a: 1, b: 1 },
];

describe("LocalTutor — all four input combinations, EN and BM", () => {
  it.each(ALL_INPUT_COMBOS)(
    "EN explains the authoritative outputs for A=$a B=$b",
    ({ a, b }) => {
      const { andOutput, finalOutput } = evaluateCircuit({ a, b });
      const reply = getLocalExplanation(makeRequest({ a, b })).reply;
      expect(reply).toContain(`A=${a} and B=${b}`);
      expect(reply).toContain(`outputs ${andOutput}`);
      expect(reply).toContain(`Y=${finalOutput}`);
    }
  );

  it.each(ALL_INPUT_COMBOS)(
    "BM explains the authoritative outputs for A=$a B=$b",
    ({ a, b }) => {
      const { andOutput, finalOutput } = evaluateCircuit({ a, b });
      const reply = getLocalExplanation(
        makeRequest({ a, b, language: "ms" })
      ).reply;
      expect(reply).toContain(`A=${a} dan B=${b}`);
      expect(reply).toContain(`mengeluarkan ${andOutput}`);
      expect(reply).toContain(`Y=${finalOutput}`);
    }
  );
});

describe("LocalTutor — incomplete circuit honesty", () => {
  it("EN: no AND placed → never implies the XOR socket is fed", () => {
    const reply = getLocalExplanation(
      makeRequest({ gate1: null, gate2: null, andOutput: 0, finalOutput: 0 })
    ).reply;
    expect(reply).toContain("still empty");
    expect(reply).not.toMatch(/outputs [01]/);
    expect(reply).not.toMatch(/Y=[01]/);
  });

  it("EN: AND placed, no XOR → explains AND only, no final output", () => {
    const reply = getLocalExplanation(
      makeRequest({ gate2: null, andOutput: 1, finalOutput: 0 })
    ).reply;
    expect(reply).toContain("outputs 1");
    expect(reply).toContain("second socket is still empty");
    expect(reply).not.toMatch(/Y=[01]/);
  });

  it("BM: no gates placed → honest empty-board wording", () => {
    const reply = getLocalExplanation(
      makeRequest({ gate1: null, gate2: null, andOutput: 0, finalOutput: 0, language: "ms" })
    ).reply;
    expect(reply).toContain("masih kosong");
    expect(reply).not.toMatch(/mengeluarkan [01]/);
    expect(reply).not.toMatch(/Y=[01]/);
  });
});

describe("LocalTutor — gate explanations", () => {
  it("EN: AND behavior stated (1 only when both inputs are 1)", () => {
    const reply = getLocalExplanation(makeRequest()).reply;
    expect(reply).toContain("AND is 1 only when both inputs are 1");
  });

  it("EN: XOR behavior stated (1 when inputs differ)", () => {
    const reply = getLocalExplanation(makeRequest()).reply;
    expect(reply).toContain("XOR is 1 when its two inputs differ");
  });

  it("BM: gate names stay technical (get AND / get XOR)", () => {
    const reply = getLocalExplanation(makeRequest({ language: "ms" })).reply;
    expect(reply).toContain("get AND");
    expect(reply).toContain("get XOR");
  });
});

describe("LocalTutor — truth-table / test-mode help", () => {
  it("EN: step-help in run-tests names both guided tests", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "step-help" })
    ).reply;
    expect(reply).toContain("A=1 and B=1");
    expect(reply).toContain("A=0 and B=1");
  });

  it("BM: step-help in run-tests names both guided tests", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "step-help", language: "ms" })
    ).reply;
    expect(reply).toContain("A=1 dan B=1");
    expect(reply).toContain("A=0 dan B=1");
  });
});

describe("LocalTutor — placement hints and mistakes", () => {
  it("EN: wrong-gate mistake gets a targeted hint", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "placement-hint", recentMistake: "wrong-gate", gate1: null, gate2: null })
    ).reply;
    expect(reply).toContain("does not belong in that socket");
  });

  it("EN: socket-occupied mistake gets a targeted hint", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "explain-state", recentMistake: "socket-occupied" })
    ).reply;
    expect(reply).toContain("already filled");
  });

  it("EN: orientation mistake gets a targeted hint", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "placement-hint", recentMistake: "orientation" })
    ).reply;
    expect(reply).toContain("Rotate the gate");
  });

  it("BM: wrong-gate mistake gets a BM hint", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "placement-hint", recentMistake: "wrong-gate", gate1: null, gate2: null, language: "ms" })
    ).reply;
    expect(reply).toContain("bukan untuk soket tersebut");
  });

  it("EN: placement-hint with AND missing points at socket 1", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "placement-hint", gate1: null, gate2: null, objectiveId: "place-and" })
    ).reply;
    expect(reply).toContain("drag the AND gate");
    expect(reply).toContain("socket 1");
  });

  it("EN: placement-hint with only XOR missing points at socket 2", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "placement-hint", gate1: "AND", gate2: null, objectiveId: "place-xor" })
    ).reply;
    expect(reply).toContain("drag the XOR gate");
    expect(reply).toContain("socket 2");
  });

  it("EN: placement-hint when both gates placed redirects to Test mode", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "placement-hint" })
    ).reply;
    expect(reply).toContain("Test mode");
  });
});

describe("LocalTutor — user questions & contract hygiene", () => {
  it("EN: offline notice is present for user-question", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "user-question", userMessage: "Why is the lamp off?" })
    ).reply;
    expect(reply).toContain("Offline tutor");
    expect(reply).toContain("Why is the lamp off?");
  });

  it("BM: offline notice is present for user-question", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "user-question", userMessage: "Kenapa lampu tak menyala?", language: "ms" })
    ).reply;
    expect(reply).toContain("luar talian");
  });

  it("long user questions are truncated in the echoed prefix", () => {
    const long = "a".repeat(300);
    const reply = getLocalExplanation(
      makeRequest({ intent: "user-question", userMessage: long })
    ).reply;
    expect(reply).not.toContain(long);
    expect(reply).toContain("…");
  });

  it("is deterministic: same request → identical reply", () => {
    const request = makeRequest({ intent: "step-help" });
    expect(getLocalExplanation(request)).toEqual(getLocalExplanation(request));
  });

  it("returns a TutorResponse shape (reply string, no state mutation)", () => {
    const request = makeRequest();
    const frozen: TutorRequest = Object.freeze({ ...request });
    const response = getLocalExplanation(frozen);
    expect(typeof response.reply).toBe("string");
    expect(response.reply.length).toBeGreaterThan(0);
    expect(Object.keys(response)).toEqual(["reply"]);
  });
});

// --- Review B regression tests -------------------------------------------------

describe("Review B — current state separated from guided test instructions", () => {
  it("EN: run-tests help labels current outputs separately, never inside the test instructions", () => {
    // Current inputs are A=0, B=0 (NOT the first guided test's A=1, B=1).
    const reply = getLocalExplanation(
      makeRequest({ intent: "step-help", a: 0, b: 0 })
    ).reply;
    // The guided tests are stated from GUIDED_TESTS, current state is labeled.
    expect(reply).toContain("first set A=1 and B=1");
    expect(reply).toContain("Right now:");
    // Current-input outputs are quoted only inside the labeled section.
    const [testsPart, nowPart] = reply.split("Right now:");
    expect(testsPart).not.toContain("outputs 0");
    expect(nowPart).toContain("A=0 and B=0");
    expect(nowPart).toContain("outputs 0");
  });

  it("BM: run-tests help labels current state with 'Keadaan semasa:'", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "step-help", a: 0, b: 0, language: "ms" })
    ).reply;
    expect(reply).toContain("mula-mula tetapkan A=1 dan B=1");
    expect(reply).toContain("Keadaan semasa:");
    const [testsPart, nowPart] = reply.split("Keadaan semasa:");
    expect(testsPart).not.toContain("mengeluarkan 0");
    expect(nowPart).toContain("A=0 dan B=0");
  });

  it("EN: no hardcoded expected outputs — guided tests state inputs and observation only", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "step-help" })
    ).reply;
    // The old bug hardcoded "the AND stays 0, and XOR gives 1" as a prediction.
    expect(reply).not.toContain("XOR gives 1");
    expect(reply).not.toContain("AND stays 0");
    expect(reply).toContain("watch the lamp");
  });
});

describe("Review B — guided test help respects incomplete circuits", () => {
  it("EN: run-tests objective with gates missing refuses test instructions", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "step-help", gate1: null, gate2: null })
    ).reply;
    expect(reply).toContain("need the full circuit");
    expect(reply).not.toContain("set A=1");
    expect(reply).not.toContain("outputs");
    expect(reply).not.toMatch(/Y=[01]/);
  });

  it("EN: run-tests objective with only XOR missing names the missing gate", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "step-help", gate1: "AND", gate2: null })
    ).reply;
    expect(reply).toContain("XOR gate is not placed yet");
    expect(reply).not.toContain("set A=1");
  });

  it("BM: run-tests objective with gates missing refuses test instructions", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "step-help", gate1: null, gate2: null, language: "ms" })
    ).reply;
    expect(reply).toContain("memerlukan litar yang lengkap");
    expect(reply).not.toContain("tetapkan A=1");
    expect(reply).not.toMatch(/Y=[01]/);
  });

  it("EN: 'complete' objective with missing gates does not claim a full circuit", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "step-help", objectiveId: "complete", gate1: null, gate2: null })
    ).reply;
    expect(reply).toContain("All objectives are marked complete");
    // Honest state description, but no "you have built the full circuit" claim.
    expect(reply).not.toContain("You have built the full circuit");
    expect(reply).toContain("still empty");
  });
});

describe("Review B — inconsistent objective/placement states", () => {
  it("EN: place-and objective with AND already placed acknowledges it, no contradiction", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "step-help", objectiveId: "place-and", gate1: "AND", gate2: null })
    ).reply;
    expect(reply).toContain("AND gate is already in socket 1");
    expect(reply).toContain("place the XOR gate in socket 2");
    // No contradictory "place the AND" instruction.
    expect(reply).not.toContain("Your goal now: place the AND");
  });

  it("EN: place-xor objective with AND missing points at the AND first", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "step-help", objectiveId: "place-xor", gate1: null, gate2: null })
    ).reply;
    expect(reply).toContain("place the AND gate first");
    expect(reply).not.toContain("Your goal now: place the XOR");
  });

  it("EN: place-xor objective with both gates placed redirects to Test mode", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "step-help", objectiveId: "place-xor" })
    ).reply;
    expect(reply).toContain("XOR gate is already in socket 2");
    expect(reply).toContain("fully assembled");
  });

  it("BM: place-and objective with AND already placed acknowledges it", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "step-help", objectiveId: "place-and", gate1: "AND", gate2: null, language: "ms" })
    ).reply;
    expect(reply).toContain("get AND sudah berada di soket 1");
    expect(reply).not.toContain("Matlamat anda sekarang: pasang get AND");
  });
});

describe("Review B — mistake-hint lookup restricted to own properties", () => {
  it("'constructor' as recentMistake is ignored, not leaked into the reply", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "explain-state", recentMistake: "constructor" })
    ).reply;
    expect(reply).not.toContain("function");
    expect(reply).not.toContain("Object");
    expect(reply).toContain("AND gate");
  });

  it("'toString' and '__proto__' as recentMistake are ignored", () => {
    for (const mistake of ["toString", "__proto__"]) {
      const reply = getLocalExplanation(
        makeRequest({ intent: "explain-state", recentMistake: mistake })
      ).reply;
      expect(reply).toContain("AND gate");
      expect(reply).not.toContain("[object");
    }
  });

  it("unknown mistake codes are ignored (no crash, normal state reply)", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "explain-state", recentMistake: "some-unknown-code" })
    ).reply;
    expect(reply).toContain("AND gate");
  });

  it("supported mistake codes still produce hints after the hardening", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "explain-state", recentMistake: "wrong-gate" })
    ).reply;
    expect(reply).toContain("does not belong in that socket");
  });
});

describe("Review B — offline user-question topic support (EN)", () => {
  it("AND-gate question gets a deterministic AND explanation", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "user-question", userMessage: "What is an AND gate?" })
    ).reply;
    expect(reply).toContain("only when both");
    expect(reply).toContain("Offline tutor");
  });

  it("XOR question gets a deterministic XOR explanation", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "user-question", userMessage: "how does XOR work?" })
    ).reply;
    expect(reply).toContain("when its two inputs differ");
  });

  it("truth-table question lists rows from the authoritative TRUTH_TABLE", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "user-question", userMessage: "show me the truth table" })
    ).reply;
    expect(reply).toContain("A=0 B=0 → AND=0, Y=0");
    expect(reply).toContain("A=1 B=1 → AND=1, Y=0");
    expect(reply).toContain("computed results");
  });

  it("lamp question with full circuit quotes the current output", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "user-question", userMessage: "why is the lamp off?" })
    ).reply;
    expect(reply).toContain("the lamp shows Y=0");
  });

  it("lamp question with incomplete circuit never implies a final output", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "user-question", userMessage: "why is the lamp off?", gate1: null, gate2: null })
    ).reply;
    expect(reply).toContain("no final output yet");
    expect(reply).not.toMatch(/Y=[01]/);
  });

  it("placement question reuses the placement hint", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "user-question", userMessage: "where do I put the gate?", gate1: null, gate2: null })
    ).reply;
    expect(reply).toContain("drag the AND gate");
    expect(reply).toContain("socket 1");
  });

  it("unsupported question is acknowledged, not faked", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "user-question", userMessage: "what is the weather today?" })
    ).reply;
    expect(reply).toContain("Offline I can only explain");
    expect(reply).toContain("live AI is needed");
  });
});

describe("Review B — offline user-question topic support (BM)", () => {
  it("soalan get AND mendapat penjelasan AND", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "user-question", userMessage: "apa fungsi get AND?", language: "ms" })
    ).reply;
    expect(reply).toContain("hanya apabila kedua-dua inputnya");
    expect(reply).toContain("luar talian");
  });

  it("soalan get XOR mendapat penjelasan XOR", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "user-question", userMessage: "bagaimana get XOR berfungsi?", language: "ms" })
    ).reply;
    expect(reply).toContain("berbeza");
  });

  it("soalan jadual kebenaran mendapat baris jadual", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "user-question", userMessage: "boleh tunjuk jadual kebenaran?", language: "ms" })
    ).reply;
    expect(reply).toContain("A=1 B=1 → AND=1, Y=0");
    expect(reply).toContain("hasil pengiraan litar");
  });

  it("soalan lampu dengan litar lengkap menyebut Y semasa", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "user-question", userMessage: "kenapa lampu tak menyala?", language: "ms" })
    ).reply;
    expect(reply).toContain("lampu menunjukkan Y=0");
  });

  it("soalan lampu dengan litar tidak lengkap tidak mendakwa ada output akhir", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "user-question", userMessage: "kenapa lampu tak menyala?", gate1: null, gate2: null, language: "ms" })
    ).reply;
    expect(reply).toContain("belum menunjukkan output akhir");
    expect(reply).not.toMatch(/Y=[01]/);
  });

  it("soalan penempatan menggunakan petunjuk penempatan", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "user-question", userMessage: "mana nak letak get ini?", gate1: null, gate2: null, language: "ms" })
    ).reply;
    expect(reply).toContain("seret get AND");
    expect(reply).toContain("soket 1");
  });

  it("soalan tidak disokong diakui secara jujur", () => {
    const reply = getLocalExplanation(
      makeRequest({ intent: "user-question", userMessage: "cuaca hari ini macam mana?", language: "ms" })
    ).reply;
    expect(reply).toContain("saya hanya boleh menerangkan");
    expect(reply).toContain("AI dalam talian");
  });
});

describe("Review B — BM wording naturalness (spot checks)", () => {
  it("XOR stage description uses natural phrasing", () => {
    const reply = getLocalExplanation(
      makeRequest({ language: "ms" })
    ).reply;
    expect(reply).toContain("XOR mengeluarkan 1 apabila kedua-dua input berbeza");
    expect(reply).not.toContain("XOR ialah 1");
  });

  it("AND stage description uses natural phrasing", () => {
    const reply = getLocalExplanation(
      makeRequest({ language: "ms" })
    ).reply;
    expect(reply).toContain("AND hanya mengeluarkan 1 apabila kedua-dua input bernilai 1");
    expect(reply).not.toContain("input ialah 1");
  });

  it("empty-board description uses natural phrasing", () => {
    const reply = getLocalExplanation(
      makeRequest({ gate1: null, gate2: null, andOutput: 0, finalOutput: 0, language: "ms" })
    ).reply;
    expect(reply).toContain("tidak akan berfungsi");
    expect(reply).not.toContain("tidak beroperasi");
  });
});
