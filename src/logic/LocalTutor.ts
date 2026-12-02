/**
 * LocalTutor — Member 4. Deterministic offline fallback explanations
 * (SDD 9.5). Used by TutorClient whenever the live AI tutor is unavailable
 * (network error, timeout, missing provider configuration, upstream failure).
 *
 * Rules (SDD 9.1/9.5, frozen contracts):
 *  - Circuit outputs in the TutorRequest were computed by the application via
 *    the sole authoritative evaluateCircuit; this module NEVER recomputes,
 *    invents, or verifies them — it only explains the supplied values. Where
 *    a full truth table is needed (truth-table questions), the rows come
 *    from TRUTH_TABLE in src/logic/CircuitEvaluator, which is derived from
 *    the authoritative evaluator — never from local constants. Guided-test
 *    input combinations come from GUIDED_TESTS in LessonEngine; expected
 *    outputs are NEVER stated or predicted.
 *  - Incomplete circuits are explained honestly: unplaced gates are never
 *    treated as connected, and no output is implied for a missing stage.
 *    Guided-test help requires a fully assembled circuit.
 *  - Current-state explanations are kept separate from guided-test
 *    instructions (labeled "Right now:" / "Keadaan semasa:") so current
 *    outputs are never described as belonging to a test's input combination.
 *  - Inconsistent objective/placement states (e.g. an objective whose gate
 *    is already placed, or a run-tests objective with gates missing) get
 *    honest, non-contradictory guidance instead of impossible instructions.
 *  - Mistake-hint lookup uses own-property checks only, so prototype keys
 *    like "constructor" or "__proto__" are safely ignored.
 *  - Offline user questions get deterministic topic support (AND, XOR,
 *    truth table, lamp/output, placement) in English and Bahasa Melayu;
 *    anything else is clearly acknowledged as unsupported offline.
 *  - The tutor is explanatory only: it never mutates circuit state, advances
 *    objectives, validates placements, or touches learner scores. Pure
 *    functions, no side effects.
 *  - English and natural Bahasa Melayu (not stiff word-for-word translation).
 *
 * Public surface:
 *  - getLocalExplanation(request: TutorRequest): TutorResponse — fallback
 *    text for any validated TutorRequest. Deterministic: same request in,
 *    same reply out.
 */

import type { TutorRequest, TutorResponse } from "../types/tutor";
import type { Language } from "../types/app";
import { GUIDED_TESTS } from "./LessonEngine";
import { TRUTH_TABLE } from "./CircuitEvaluator";

/** BM/EN gate names; technical terms stay Latin-script per project i18n rules. */
const GATE_NAMES: Record<Language, { AND: string; XOR: string }> = {
  en: { AND: "AND gate", XOR: "XOR gate" },
  ms: { AND: "get AND", XOR: "get XOR" },
};

const MISTAKE_HINTS: Record<Language, Record<string, string>> = {
  en: {
    "wrong-gate": "That gate does not belong in that socket — check which gate type the board expects there.",
    "socket-occupied": "That socket is already filled — each socket holds exactly one gate.",
    orientation: "Rotate the gate so it aligns with the socket before releasing.",
  },
  ms: {
    "wrong-gate": "Get itu bukan untuk soket tersebut — semak jenis get yang diperlukan di situ.",
    "socket-occupied": "Soket itu sudah diisi — setiap soket hanya memuat satu get.",
    orientation: "Putar get supaya sejajar dengan soket sebelum melepaskannya.",
  },
};

export function getLocalExplanation(request: TutorRequest): TutorResponse {
  const reply =
    request.language === "ms"
      ? replyInBM(request)
      : replyInEN(request);
  return { reply };
}

function replyInEN(request: TutorRequest): string {
  const { andStage, finalStage } = describeStagesEN(request);
  switch (request.intent) {
    case "explain-state":
      return explainStateEN(request, andStage, finalStage);
    case "placement-hint":
      return placementHintEN(request);
    case "step-help":
      return stepHelpEN(request, andStage, finalStage);
    case "user-question":
      return userQuestionEN(request, andStage, finalStage);
  }
  // Unreachable for the frozen TutorIntent union; keeps the function total.
  return explainStateEN(request, andStage, finalStage);
}

function replyInBM(request: TutorRequest): string {
  const { andStage, finalStage } = describeStagesBM(request);
  switch (request.intent) {
    case "explain-state":
      return explainStateBM(request, andStage, finalStage);
    case "placement-hint":
      return placementHintBM(request);
    case "step-help":
      return stepHelpBM(request, andStage, finalStage);
    case "user-question":
      return userQuestionBM(request, andStage, finalStage);
  }
  // Unreachable for the frozen TutorIntent union; keeps the function total.
  return explainStateBM(request, andStage, finalStage);
}

// --- Stage description helpers ----------------------------------------------

/**
 * Honest description of the two wiring stages. Stage 1 (AND) always exists as
 * a socket to fill; stage 2 (XOR) only carries a real signal once stage 1 is
 * placed. Outputs from the request are quoted as application-computed facts.
 */
function describeStagesEN(request: TutorRequest): { andStage: string; finalStage: string } {
  const g1 = GATE_NAMES.en.AND;
  const g2 = GATE_NAMES.en.XOR;
  if (request.gate1 === null) {
    return {
      andStage: `The first socket is still empty — no ${g1} is connected yet, so there is nothing feeding the second socket.`,
      finalStage: `The ${g2} socket is also unpowered: without the ${g1}, the circuit cannot produce an output.`,
    };
  }
  const andStage = `The ${g1} in socket 1 takes A=${request.inputA} and B=${request.inputB} and outputs ${request.andOutput} (AND is 1 only when both inputs are 1).`;
  if (request.gate2 === null) {
    return {
      andStage,
      finalStage: `The second socket is still empty — no ${g2} is connected yet, so the circuit has no final output.`,
    };
  }
  return {
    andStage,
    finalStage: `The ${g2} in socket 2 combines that ${request.andOutput} with B=${request.inputB} and outputs Y=${request.finalOutput} (XOR is 1 when its two inputs differ).`,
  };
}

function describeStagesBM(request: TutorRequest): { andStage: string; finalStage: string } {
  const g1 = GATE_NAMES.ms.AND;
  const g2 = GATE_NAMES.ms.XOR;
  if (request.gate1 === null) {
    return {
      andStage: `Soket pertama masih kosong — ${g1} belum dipasang, jadi tiada isyarat masuk ke soket kedua.`,
      finalStage: `${g2} juga tidak akan berfungsi: tanpa ${g1}, litar tidak dapat menghasilkan sebarang output.`,
    };
  }
  const andStage = `${g1} di soket 1 menerima A=${request.inputA} dan B=${request.inputB}, lalu mengeluarkan ${request.andOutput} (AND hanya mengeluarkan 1 apabila kedua-dua input bernilai 1).`;
  if (request.gate2 === null) {
    return {
      andStage,
      finalStage: `Soket kedua masih kosong — ${g2} belum dipasang, jadi litar belum mempunyai output akhir.`,
    };
  }
  return {
    andStage,
    finalStage: `${g2} di soket 2 menggabungkan ${request.andOutput} itu dengan B=${request.inputB} dan mengeluarkan Y=${request.finalOutput} (XOR mengeluarkan 1 apabila kedua-dua input berbeza).`,
  };
}

// --- Intent explainers --------------------------------------------------------

function explainStateEN(
  request: TutorRequest,
  andStage: string,
  finalStage: string
): string {
  const parts = [andStage, finalStage];
  if (request.gate1 !== null && request.gate2 !== null) {
    parts.push(`Right now the lamp shows Y=${request.finalOutput}.`);
  }
  const mistake = mistakeHintEN(request);
  if (mistake) parts.push(mistake);
  return parts.join(" ");
}

function explainStateBM(
  request: TutorRequest,
  andStage: string,
  finalStage: string
): string {
  const parts = [andStage, finalStage];
  if (request.gate1 !== null && request.gate2 !== null) {
    parts.push(`Sekarang lampu menunjukkan Y=${request.finalOutput}.`);
  }
  const mistake = mistakeHintBM(request);
  if (mistake) parts.push(mistake);
  return parts.join(" ");
}

function placementHintEN(request: TutorRequest): string {
  const nextGate =
    request.gate1 === null
      ? GATE_NAMES.en.AND
      : request.gate2 === null
        ? GATE_NAMES.en.XOR
        : null;
  const mistake = mistakeHintEN(request);
  if (nextGate) {
    const socket = nextGate === GATE_NAMES.en.AND ? "socket 1 (the first slot)" : "socket 2 (the second slot)";
    const base = `Next step: drag the ${nextGate} from the inventory into ${socket}.`;
    return mistake ? `${mistake} ${base}` : base;
  }
  const done = `Both gates are already placed — switch to Test mode and try the input combinations.`;
  return mistake ? `${mistake} ${done}` : done;
}

function placementHintBM(request: TutorRequest): string {
  const nextGate =
    request.gate1 === null
      ? GATE_NAMES.ms.AND
      : request.gate2 === null
        ? GATE_NAMES.ms.XOR
        : null;
  const mistake = mistakeHintBM(request);
  if (nextGate) {
    const socket = nextGate === GATE_NAMES.ms.AND ? "soket 1 (slot pertama)" : "soket 2 (slot kedua)";
    const base = `Langkah seterusnya: seret ${nextGate} dari inventori ke ${socket}.`;
    return mistake ? `${mistake} ${base}` : base;
  }
  const done = `Kedua-dua get sudah dipasang — tukar ke mod Uji dan cuba semua kombinasi input.`;
  return mistake ? `${mistake} ${done}` : done;
}

/**
 * Guided-objective help. Inconsistent objective/placement states are handled
 * honestly: an objective whose gate is already placed is acknowledged, an
 * XOR objective with the AND prerequisite missing points at the AND first,
 * and run-tests help refuses to give test instructions until the circuit is
 * fully assembled. Guided-test input combinations come from LessonEngine's
 * GUIDED_TESTS; expected outputs are never stated. Current circuit state is
 * described in a separate, clearly labeled sentence — never inside the test
 * instructions.
 */
function stepHelpEN(
  request: TutorRequest,
  andStage: string,
  finalStage: string
): string {
  switch (request.objectiveId) {
    case "place-and":
      if (request.gate1 !== null) {
        const next =
          request.gate2 === null
            ? `Next, place the ${GATE_NAMES.en.XOR} in socket 2.`
            : `The circuit is fully assembled — switch to Test mode and try the input combinations.`;
        return `The ${GATE_NAMES.en.AND} is already in socket 1. ${next}`;
      }
      return `Your goal now: place the ${GATE_NAMES.en.AND} in socket 1. ${andStage} Pick the ${GATE_NAMES.en.AND} from the inventory, drag it over the board, and release it when the first socket highlights.`;
    case "place-xor":
      if (request.gate2 !== null) {
        const next =
          request.gate1 === null
            ? `However, the ${GATE_NAMES.en.AND} for socket 1 is still missing — place it first.`
            : `The circuit is fully assembled — switch to Test mode and try the input combinations.`;
        return `The ${GATE_NAMES.en.XOR} is already in socket 2. ${next}`;
      }
      if (request.gate1 === null) {
        return `Your goal is the ${GATE_NAMES.en.XOR} in socket 2, but the ${GATE_NAMES.en.AND} for socket 1 is not placed yet — place the ${GATE_NAMES.en.AND} first, then the ${GATE_NAMES.en.XOR}.`;
      }
      return `Your goal now: place the ${GATE_NAMES.en.XOR} in socket 2. ${andStage} Pick the ${GATE_NAMES.en.XOR} from the inventory and release it over the second socket once it highlights.`;
    case "run-tests": {
      if (request.gate1 === null || request.gate2 === null) {
        const missing = request.gate1 === null ? GATE_NAMES.en.AND : GATE_NAMES.en.XOR;
        return `The guided tests need the full circuit, but the ${missing} is not placed yet — finish building the circuit first, then set the inputs.`;
      }
      const [first, second] = GUIDED_TESTS;
      const tests = `Guided tests: first set A=${first.a} and B=${first.b}, then set A=${second.a} and B=${second.b}, and watch the lamp after each change.`;
      return `${tests} Right now: ${andStage} ${finalStage}`;
    }
    case "complete":
      if (request.gate1 === null || request.gate2 === null) {
        // Inconsistent state: completion claimed but gates are missing —
        // describe the board honestly, without the full-circuit claim.
        return `All objectives are marked complete. ${andStage} ${finalStage}`;
      }
      return `All objectives are complete. ${andStage} ${finalStage} You have built the full circuit: A AND B, then XOR with B.`;
  }
  // objectiveId is a validated LessonPhase string; unreachable in practice.
  return explainStateEN(request, andStage, finalStage);
}

function stepHelpBM(
  request: TutorRequest,
  andStage: string,
  finalStage: string
): string {
  switch (request.objectiveId) {
    case "place-and":
      if (request.gate1 !== null) {
        const next =
          request.gate2 === null
            ? `Langkah seterusnya: pasang ${GATE_NAMES.ms.XOR} di soket 2.`
            : `Litar sudah lengkap — tukar ke mod Uji dan cuba kombinasi input.`;
        return `${GATE_NAMES.ms.AND} sudah berada di soket 1. ${next}`;
      }
      return `Matlamat anda sekarang: pasang ${GATE_NAMES.ms.AND} di soket 1. ${andStage} Ambil ${GATE_NAMES.ms.AND} dari inventori, seret ke papan, dan lepaskan apabila soket pertama menyala.`;
    case "place-xor":
      if (request.gate2 !== null) {
        const next =
          request.gate1 === null
            ? `Walau bagaimanapun, ${GATE_NAMES.ms.AND} untuk soket 1 masih belum dipasang — pasangkan ia dahulu.`
            : `Litar sudah lengkap — tukar ke mod Uji dan cuba kombinasi input.`;
        return `${GATE_NAMES.ms.XOR} sudah berada di soket 2. ${next}`;
      }
      if (request.gate1 === null) {
        return `Matlamat anda ialah ${GATE_NAMES.ms.XOR} di soket 2, tetapi ${GATE_NAMES.ms.AND} untuk soket 1 belum dipasang — pasang ${GATE_NAMES.ms.AND} dahulu, kemudian ${GATE_NAMES.ms.XOR}.`;
      }
      return `Matlamat anda sekarang: pasang ${GATE_NAMES.ms.XOR} di soket 2. ${andStage} Ambil ${GATE_NAMES.ms.XOR} dari inventori dan lepaskan di soket kedua apabila ia menyala.`;
    case "run-tests": {
      if (request.gate1 === null || request.gate2 === null) {
        const missing = request.gate1 === null ? GATE_NAMES.ms.AND : GATE_NAMES.ms.XOR;
        return `Ujian terpandu memerlukan litar yang lengkap, tetapi ${missing} belum dipasang — lengkapkan litar dahulu sebelum menetapkan input.`;
      }
      const [first, second] = GUIDED_TESTS;
      const tests = `Ujian terpandu: mula-mula tetapkan A=${first.a} dan B=${first.b}, kemudian tetapkan A=${second.a} dan B=${second.b}, dan perhatikan lampu selepas setiap perubahan.`;
      return `${tests} Keadaan semasa: ${andStage} ${finalStage}`;
    }
    case "complete":
      if (request.gate1 === null || request.gate2 === null) {
        // Inconsistent state: completion claimed but gates are missing —
        // describe the board honestly, without the full-circuit claim.
        return `Semua objektif ditanda sebagai selesai. ${andStage} ${finalStage}`;
      }
      return `Semua objektif telah selesai. ${andStage} ${finalStage} Anda telah membina litar lengkap: A AND B, kemudian XOR dengan B.`;
  }
  // objectiveId is a validated LessonPhase string; unreachable in practice.
  return explainStateBM(request, andStage, finalStage);
}

// --- Offline user-question topic support --------------------------------------

type QuestionTopic =
  | "truth-table"
  | "placement"
  | "xor"
  | "and"
  | "lamp"
  | "unsupported";

/**
 * Deterministic topic detection from the learner's question text. Order
 * matters: placement verbs win over gate names (intent beats subject),
 * distinctive terms (truth table, XOR) before the generic AND/lamp words.
 */
function detectTopic(message: string): QuestionTopic {
  const m = message.toLowerCase();
  if (/truth\s*table|jadual/.test(m)) return "truth-table";
  if (
    /\b(place|placing|put|drag|drop|socket|inventory)\b/.test(m) ||
    /pasang|letak|seret|tarik|soket|inventori/.test(m)
  ) {
    return "placement";
  }
  if (/\bxor\b/.test(m)) return "xor";
  if (
    /\band\s+gate|gate\s+and|get\s+and/.test(m) ||
    /apa\s+itu\s+and|what\s+is\s+(an?\s+)?and|how\s+does\s+and/.test(m) ||
    /fungsi\s+and|bagaimana\s+and|kerja\s+and/.test(m)
  ) {
    return "and";
  }
  if (/lampu|\blamp\b|output|hasil|menyala/.test(m)) return "lamp";
  return "unsupported";
}

function userQuestionEN(
  request: TutorRequest,
  andStage: string,
  finalStage: string
): string {
  const question = request.userMessage ? `About "${shorten(request.userMessage, 80)}": ` : "";
  const topic = request.userMessage ? detectTopic(request.userMessage) : "unsupported";
  const answer = topicAnswerEN(topic, request, andStage, finalStage);
  return `${question}${answer} (Offline tutor: live AI is unavailable right now, so this is a local explanation.)`;
}

function userQuestionBM(
  request: TutorRequest,
  andStage: string,
  finalStage: string
): string {
  const question = request.userMessage ? `Tentang "${shorten(request.userMessage, 80)}": ` : "";
  const topic = request.userMessage ? detectTopic(request.userMessage) : "unsupported";
  const answer = topicAnswerBM(topic, request, andStage, finalStage);
  return `${question}${answer} (Tutor luar talian: AI dalam talian tidak tersedia buat masa ini, jadi ini penjelasan luar talian.)`;
}

/**
 * Truth-table rows formatted from the authoritative TRUTH_TABLE (itself
 * derived from evaluateCircuit — never recalculated or hardcoded here).
 */
function truthTableRows(): string {
  return TRUTH_TABLE.map(
    (row) => `A=${row.a} B=${row.b} → AND=${row.andOutput}, Y=${row.finalOutput}`
  ).join("; ");
}

function topicAnswerEN(
  topic: QuestionTopic,
  request: TutorRequest,
  andStage: string,
  finalStage: string
): string {
  switch (topic) {
    case "and":
      return `The AND gate outputs 1 only when both of its inputs are 1; otherwise it outputs 0. In this circuit its inputs are A and B.`;
    case "xor":
      return `The XOR gate outputs 1 when its two inputs differ, and 0 when they are the same. In this circuit it combines the AND result with B.`;
    case "truth-table":
      return `Truth table for the whole circuit: ${truthTableRows()}. These are the circuit's computed results.`;
    case "lamp":
      if (request.gate1 !== null && request.gate2 !== null) {
        return `Right now the lamp shows Y=${request.finalOutput}. ${andStage} ${finalStage}`;
      }
      return `${andStage} ${finalStage} There is no final output yet.`;
    case "placement":
      return placementHintEN(request);
    case "unsupported":
      return `Offline I can only explain the AND gate, the XOR gate, the truth table, the current lamp/output, and how to place gates. For other questions, live AI is needed.`;
  }
}

function topicAnswerBM(
  topic: QuestionTopic,
  request: TutorRequest,
  andStage: string,
  finalStage: string
): string {
  switch (topic) {
    case "and":
      return `Get AND mengeluarkan 1 hanya apabila kedua-dua inputnya bernilai 1; jika tidak, ia mengeluarkan 0. Dalam litar ini, inputnya ialah A dan B.`;
    case "xor":
      return `Get XOR mengeluarkan 1 apabila kedua-dua inputnya berbeza, dan 0 apabila sama. Dalam litar ini, ia menggabungkan hasil AND dengan B.`;
    case "truth-table":
      return `Jadual kebenaran untuk keseluruhan litar: ${truthTableRows()}. Ini hasil pengiraan litar.`;
    case "lamp":
      if (request.gate1 !== null && request.gate2 !== null) {
        return `Sekarang lampu menunjukkan Y=${request.finalOutput}. ${andStage} ${finalStage}`;
      }
      return `${andStage} ${finalStage} Lampu belum menunjukkan output akhir.`;
    case "placement":
      return placementHintBM(request);
    case "unsupported":
      return `Secara luar talian, saya hanya boleh menerangkan get AND, get XOR, jadual kebenaran, keadaan lampu/output semasa, dan cara memasang get. Soalan lain memerlukan AI dalam talian.`;
  }
}

// --- Shared helpers -----------------------------------------------------------

function mistakeHintEN(request: TutorRequest): string | null {
  if (!request.recentMistake) return null;
  return lookupMistakeHint("en", request.recentMistake);
}

function mistakeHintBM(request: TutorRequest): string | null {
  if (!request.recentMistake) return null;
  return lookupMistakeHint("ms", request.recentMistake);
}

/**
 * Own-property lookup only: prototype keys ("constructor", "toString",
 * "__proto__", …) and unknown mistake codes are safely ignored instead of
 * leaking inherited functions into the reply.
 */
function lookupMistakeHint(language: Language, mistake: string): string | null {
  const table = MISTAKE_HINTS[language];
  if (Object.prototype.hasOwnProperty.call(table, mistake)) {
    return table[mistake];
  }
  return null;
}

function shorten(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 1)}…`;
}
