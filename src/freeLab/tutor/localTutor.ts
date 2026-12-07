/**
 * L2 — deterministic Free Lab tutor fallback (owner: Member B). Pure.
 *
 * Used by TutorClient whenever the live ILMU tutor is unavailable (no
 * credentials, network or provider error, timeout, rate limit). It answers
 * from the same engine-computed facts the live tutor receives
 * (describeFreeLabCircuit) and from the existing component glossary
 * (src/i18n freeLab.explain.*), in English or Bahasa Melayu:
 *  - what the circuit does (one Boolean expression per LED, half adders),
 *  - why an LED is on, off or unresolved, and which wires are missing,
 *  - the selected part, any named gate,
 *  - half adder, full adder, NAND vs NOR and simplification help,
 *  - starting guidance for an empty board.
 * It never treats an unresolved signal as LOW, never mentions a part or
 * wire that is not in the snapshot, and never changes the circuit.
 */
import type { FreeLabTutorRequest, TutorResponse } from "../../types/tutor";
import type { Language } from "../../types/app";
import { en } from "../../i18n/en";
import { ms } from "../../i18n/ms";
import { FREE_LAB_GATE_TYPES } from "../contracts/ports";
import type { FreeLabGateType } from "../contracts/types";
import { describeFreeLabCircuit, type CircuitFacts, type InputFact, type LedFact, type PartFact, type SignalWord } from "./facts";

const DICT = { en, ms } as const;

/** Glossary text from the app dictionaries (same words as the Explain card). */
function glossary(lang: Language, path: string): string {
  let node: unknown = DICT[lang];
  for (const seg of path.split(".")) {
    if (typeof node !== "object" || node === null || !(seg in node)) return "";
    node = (node as Record<string, unknown>)[seg];
  }
  return typeof node === "string" ? node : "";
}

interface Words {
  signal: Record<SignalWord, string>;
  empty: string;
  summary: (parts: number, wires: number) => string;
  ledShows: (led: string, expr: string, state: string) => string;
  noLeds: string;
  gateOutput: (label: string, signal: string) => string;
  halfAdder: (sum: string, carry: string, a: string, b: string) => string;
  noWire: (list: string) => string;
  unused: (list: string) => string;
  ledOn: (led: string) => string;
  ledOff: (led: string, driver: string, why: string) => string;
  ledOffPlain: (led: string, driver: string) => string;
  ledNoWire: (led: string) => string;
  ledUpstream: (led: string, driver: string) => string;
  allGood: string;
  recentError: (text: string) => string;
  selectedIs: (label: string, what: string) => string;
  inputsNow: (list: string) => string;
  inputFrom: (n: number, from: string, signal: string) => string;
  inputNone: (n: number) => string;
  outputNow: (signal: string) => string;
  outputUnresolvedWire: string;
  outputUnresolvedUpstream: string;
  feedsNow: (list: string) => string;
  feedsNothing: string;
  switchNow: (signal: string) => string;
  noSelection: string;
  halfAdderHow: string;
  fullAdderHow: string;
  nandNor: string;
  simplifyIntro: string;
  sameInputs: (label: string, type: string, source: string) => string;
  doubleNot: (a: string, b: string) => string;
  nothingToSimplify: string;
  offline: string;
}

const EN: Words = {
  signal: { HIGH: "HIGH", LOW: "LOW", UNRESOLVED: "unresolved" },
  empty:
    "Your board is empty. A good first circuit: add two switches, one gate and an LED. Wire SW 1 to the gate's input 1, SW 2 to input 2, and the gate's output to the LED, then flip the switches and watch the LED.",
  summary: (p, w) => `Your circuit has ${p} part${p === 1 ? "" : "s"} and ${w} wire${w === 1 ? "" : "s"}.`,
  ledShows: (led, expr, state) => `${led} shows ${expr}; it is ${state} now.`,
  noLeds: "There is no LED yet, so no output is shown. Add an LED and wire a gate's output to it.",
  gateOutput: (l, s) => `${l} outputs ${s}.`,
  halfAdder: (sum, carry, a, b) => `This is a half adder: ${sum} gives the sum and ${carry} the carry of ${a} and ${b}.`,
  noWire: (list) => `These inputs have no wire, so their signals are unresolved (not LOW): ${list}.`,
  unused: (list) => `These outputs are not connected to anything yet: ${list}.`,
  ledOn: (led) => `${led} is on because its input is HIGH.`,
  ledOff: (led, d, why) => `${led} is off because ${d} outputs LOW: ${why}.`,
  ledOffPlain: (led, d) => `${led} is off because ${d} outputs LOW.`,
  ledNoWire: (led) => `${led} shows a question mark because its input has no wire.`,
  ledUpstream: (led, d) => `${led} shows a question mark because ${d}'s output is unresolved: one of its inputs is not connected further back.`,
  allGood: "Every input has a wire and every signal is resolved.",
  recentError: (text) => `Your last action was refused: ${text}`,
  selectedIs: (label, what) => `${label}: ${what}`,
  inputsNow: (list) => `Right now: ${list}.`,
  inputFrom: (n, from, s) => `input ${n} comes from ${from} (${s})`,
  inputNone: (n) => `input ${n} has no wire (unresolved)`,
  outputNow: (s) => `Its output is ${s}.`,
  outputUnresolvedWire: "Its output is unresolved because an input has no wire.",
  outputUnresolvedUpstream: "Its output is unresolved because an input depends on an unresolved signal.",
  feedsNow: (list) => `It feeds ${list}.`,
  feedsNothing: "Its output is not connected to anything yet.",
  switchNow: (s) => `It is ${s} now. Tap it to flip it.`,
  noSelection: "No part is selected. Tap a part (or point at it) and ask again.",
  halfAdderHow:
    "A half adder adds two bits. Add SW 1, SW 2, one XOR, one AND and two LEDs. Wire SW 1 to input 1 and SW 2 to input 2 of both gates. The XOR output is the sum (to LED 1) and the AND output is the carry (to LED 2). Check: 1 + 1 gives sum LOW and carry HIGH.",
  fullAdderHow:
    "A full adder adds three bits (A, B and carry-in) using two half adders and an OR gate. Use 3 switches, 2 XOR, 2 AND, 1 OR and 2 LEDs (10 parts). XOR 1 and AND 1 take A and B. XOR 2 and AND 2 take XOR 1's output and the carry-in. XOR 2 is the sum. OR 1 combines AND 1 and AND 2 into the carry-out.",
  nandNor:
    "NAND is AND with the output flipped: it is LOW only when both inputs are HIGH. NOR is OR with the output flipped: it is HIGH only when both inputs are LOW. Both are universal: any circuit can be built from NAND gates alone, or from NOR gates alone.",
  simplifyIntro: "Ways to simplify:",
  sameInputs: (l, t, s) => `${l} (${t}) has ${s} on both inputs, so ${t === "AND" || t === "OR" ? `it just passes ${s} through and can be removed` : t === "XOR" ? "it is always LOW" : t === "XNOR" ? "it is always HIGH" : `it acts as NOT ${s}; a NOT gate is simpler`}.`,
  doubleNot: (a, b) => `${a} feeds ${b}: two NOT gates cancel out, so both can be removed.`,
  nothingToSimplify:
    "I see no obvious redundancy. General rules: two NOTs in a row cancel, a gate with the same signal on both inputs can often be replaced, and NOT after AND is one NAND (NOT after OR is one NOR).",
  offline:
    "I can explain your circuit, why an LED is on, off or unresolved, which wires are missing, the selected part, any gate, half and full adders, NAND vs NOR and how to simplify.",
};

const MS: Words = {
  signal: { HIGH: "TINGGI", LOW: "RENDAH", UNRESOLVED: "tidak ditentukan" },
  empty:
    "Papan anda masih kosong. Litar pertama yang baik: tambah dua suis, satu get dan satu LED. Sambungkan SW 1 ke input 1 get, SW 2 ke input 2, dan output get ke LED, kemudian tukar suis dan perhatikan LED.",
  summary: (p, w) => `Litar anda mempunyai ${p} komponen dan ${w} wayar.`,
  ledShows: (led, expr, state) => `${led} memaparkan ${expr}; kini ${state}.`,
  noLeds: "Belum ada LED, jadi tiada output dipaparkan. Tambah LED dan sambungkan output get kepadanya.",
  gateOutput: (l, s) => `Output ${l} ialah ${s}.`,
  halfAdder: (sum, carry, a, b) => `Ini ialah penambah separuh: ${sum} memberi hasil tambah dan ${carry} memberi bawaan bagi ${a} dan ${b}.`,
  noWire: (list) => `Input berikut tiada wayar, jadi isyaratnya tidak ditentukan (bukan RENDAH): ${list}.`,
  unused: (list) => `Output berikut belum disambungkan ke mana-mana: ${list}.`,
  ledOn: (led) => `${led} menyala kerana inputnya TINGGI.`,
  ledOff: (led, d, why) => `${led} padam kerana output ${d} RENDAH: ${why}.`,
  ledOffPlain: (led, d) => `${led} padam kerana output ${d} RENDAH.`,
  ledNoWire: (led) => `${led} menunjukkan tanda soal kerana inputnya tiada wayar.`,
  ledUpstream: (led, d) => `${led} menunjukkan tanda soal kerana output ${d} tidak ditentukan: salah satu inputnya belum disambungkan di bahagian awal.`,
  allGood: "Setiap input mempunyai wayar dan setiap isyarat telah ditentukan.",
  recentError: (text) => `Tindakan terakhir anda ditolak: ${text}`,
  selectedIs: (label, what) => `${label}: ${what}`,
  inputsNow: (list) => `Keadaan semasa: ${list}.`,
  inputFrom: (n, from, s) => `input ${n} datang daripada ${from} (${s})`,
  inputNone: (n) => `input ${n} tiada wayar (tidak ditentukan)`,
  outputNow: (s) => `Outputnya ${s}.`,
  outputUnresolvedWire: "Outputnya tidak ditentukan kerana satu input tiada wayar.",
  outputUnresolvedUpstream: "Outputnya tidak ditentukan kerana satu input bergantung pada isyarat yang tidak ditentukan.",
  feedsNow: (list) => `Ia menyalurkan isyarat ke ${list}.`,
  feedsNothing: "Outputnya belum disambungkan ke mana-mana.",
  switchNow: (s) => `Kini ${s}. Ketik untuk menukarnya.`,
  noSelection: "Tiada komponen dipilih. Ketik komponen (atau tuding padanya) dan tanya lagi.",
  halfAdderHow:
    "Penambah separuh menambah dua bit. Tambah SW 1, SW 2, satu XOR, satu AND dan dua LED. Sambungkan SW 1 ke input 1 dan SW 2 ke input 2 bagi kedua-dua get. Output XOR ialah hasil tambah (ke LED 1) dan output AND ialah bawaan (ke LED 2). Semak: 1 + 1 memberi hasil tambah RENDAH dan bawaan TINGGI.",
  fullAdderHow:
    "Penambah penuh menambah tiga bit (A, B dan bawaan masuk) menggunakan dua penambah separuh dan satu get OR. Gunakan 3 suis, 2 XOR, 2 AND, 1 OR dan 2 LED (10 komponen). XOR 1 dan AND 1 menerima A dan B. XOR 2 dan AND 2 menerima output XOR 1 dan bawaan masuk. XOR 2 ialah hasil tambah. OR 1 menggabungkan AND 1 dan AND 2 menjadi bawaan keluar.",
  nandNor:
    "NAND ialah AND dengan output diterbalikkan: RENDAH hanya apabila kedua-dua input TINGGI. NOR ialah OR dengan output diterbalikkan: TINGGI hanya apabila kedua-dua input RENDAH. Kedua-duanya universal: sebarang litar boleh dibina dengan get NAND sahaja, atau get NOR sahaja.",
  simplifyIntro: "Cara untuk meringkaskan:",
  sameInputs: (l, t, s) => `${l} (${t}) menerima ${s} pada kedua-dua input, jadi ${t === "AND" || t === "OR" ? `ia hanya meneruskan ${s} dan boleh dibuang` : t === "XOR" ? "ia sentiasa RENDAH" : t === "XNOR" ? "ia sentiasa TINGGI" : `ia bertindak sebagai NOT ${s}; get NOT lebih ringkas`}.`,
  doubleNot: (a, b) => `${a} menyalurkan ke ${b}: dua get NOT saling membatalkan, jadi kedua-duanya boleh dibuang.`,
  nothingToSimplify:
    "Saya tidak nampak bahagian berlebihan yang jelas. Panduan umum: dua NOT berturutan saling membatalkan, get dengan isyarat yang sama pada kedua-dua input selalunya boleh diganti, dan NOT selepas AND ialah satu NAND (NOT selepas OR ialah satu NOR).",
  offline:
    "Saya boleh menerangkan litar anda, sebab LED menyala, padam atau tidak ditentukan, wayar yang belum disambung, komponen yang dipilih, sebarang get, penambah separuh dan penuh, NAND berbanding NOR dan cara meringkaskan litar.",
};

const WORDS: Record<Language, Words> = { en: EN, ms: MS };

type Topic =
  | "circuit"
  | "problems"
  | "selected"
  | "half-adder"
  | "full-adder"
  | "nand-nor"
  | "simplify"
  | { gate: FreeLabGateType }
  | "unknown";

/** Which question the learner asked (intent first, then the message text, EN + BM). */
export function freeLabTopic(request: Pick<FreeLabTutorRequest, "intent" | "userMessage">): Topic {
  if (request.intent === "explain-circuit") return "circuit";
  if (request.intent === "explain-selected") return "selected";
  if (request.intent === "find-problems") return "problems";
  const q = ` ${(request.userMessage ?? "").toLowerCase()} `;
  if (/full[\s-]*adder|penambah\s+penuh/.test(q)) return "full-adder";
  if (/half[\s-]*adder|penambah\s+separuh/.test(q)) return "half-adder";
  if (/\bnand\b/.test(q) && /\bnor\b/.test(q)) return "nand-nor";
  if (/simplif|simpler|reduce|ringkas|permudah|mudahkan/.test(q)) return "simplify";
  if (/unresolved|question mark|undetermined|tidak ditentukan|tanda soal|missing|connect|wire|sambung|wayar|led|lamp|light|\boff\b|padam|menyala|why\b|kenapa|mengapa/.test(q)) {
    return "problems";
  }
  if (/selected|this (part|gate|component|switch)|dipilih|(komponen|get|suis) ini/.test(q)) return "selected";
  for (const g of FREE_LAB_GATE_TYPES) if (new RegExp(`\\b${g.toLowerCase()}\\b`).test(q)) return { gate: g };
  if (/circuit|what does|do\b|litar|apa (yang )?(dilakukan|fungsi)/.test(q)) return "circuit";
  return "unknown";
}

const join = (items: readonly string[]) => items.join(", ");

function ledLine(w: Words, lang: Language, led: LedFact, parts: readonly PartFact[]): string {
  if (led.state === "ON") return w.ledOn(led.label);
  if (led.state === "OFF") {
    const driver = parts.find((p) => p.label === led.drivenBy);
    const why = driver && driver.type !== "SWITCH" && driver.type !== "LED" ? glossary(lang, `freeLab.explain.why.${driver.type}.low`) : "";
    return why ? w.ledOff(led.label, led.drivenBy ?? "?", why) : w.ledOffPlain(led.label, led.drivenBy ?? "?");
  }
  return led.drivenBy === null || led.reason === "unconnected-input" ? w.ledNoWire(led.label) : w.ledUpstream(led.label, led.drivenBy);
}

function circuitAnswer(w: Words, lang: Language, f: CircuitFacts): string {
  const out = [w.summary(f.counts.parts, f.counts.wires)];
  for (const p of f.patterns) out.push(w.halfAdder(p.sum, p.carry, p.inputs[0], p.inputs[1]));
  if (f.leds.length === 0) {
    out.push(w.noLeds);
    for (const p of f.parts) if (p.type !== "SWITCH" && p.output) out.push(w.gateOutput(p.label, w.signal[p.output]));
  }
  for (const led of f.leds) {
    const state = led.state === "ON" ? (lang === "ms" ? "menyala" : "on") : led.state === "OFF" ? (lang === "ms" ? "padam" : "off") : w.signal.UNRESOLVED;
    out.push(w.ledShows(led.label, led.expression, state));
  }
  if (f.unconnectedInputs.length > 0) out.push(w.noWire(join(f.unconnectedInputs)));
  return out.join(" ");
}

function problemsAnswer(w: Words, lang: Language, f: CircuitFacts, recentError: string | undefined): string {
  const out: string[] = [];
  if (recentError) {
    const text = glossary(lang, `freeLab.errors.${recentError}`);
    if (text) out.push(w.recentError(text));
  }
  if (f.leds.length === 0) out.push(w.noLeds);
  for (const led of f.leds) out.push(ledLine(w, lang, led, f.parts));
  if (f.unconnectedInputs.length > 0) out.push(w.noWire(join(f.unconnectedInputs)));
  if (f.unusedOutputs.length > 0) out.push(w.unused(join(f.unusedOutputs)));
  if (f.unconnectedInputs.length === 0 && f.unresolvedOutputs.length === 0 && f.leds.length > 0) out.push(w.allGood);
  return out.join(" ");
}

function inputText(w: Words, i: InputFact, n: number): string {
  return i.from === null ? w.inputNone(n) : w.inputFrom(n, i.from, w.signal[i.signal]);
}

function selectedAnswer(w: Words, lang: Language, f: CircuitFacts): string {
  const p = f.selected;
  if (!p) return w.noSelection;
  const out = [w.selectedIs(p.label, glossary(lang, `freeLab.explain.what.${p.type}`)), glossary(lang, `freeLab.explain.rule.${p.type}`)];
  if (p.type === "SWITCH") {
    out.push(w.switchNow(w.signal[p.switchValue ?? "UNRESOLVED"]));
  } else {
    out.push(w.inputsNow(p.inputs.map((i, k) => inputText(w, i, k + 1)).join("; ")));
    if (p.type === "LED") {
      const led = f.leds.find((l) => l.label === p.label);
      if (led) out.push(ledLine(w, lang, led, f.parts));
    } else if (p.output === "UNRESOLVED") {
      out.push(p.inputs.some((i) => i.from === null) ? w.outputUnresolvedWire : w.outputUnresolvedUpstream);
    } else if (p.output) {
      out.push(w.outputNow(w.signal[p.output]));
    }
  }
  if (p.type !== "LED") out.push(p.feeds.length > 0 ? w.feedsNow(join(p.feeds)) : w.feedsNothing);
  return out.filter(Boolean).join(" ");
}

function simplifyAnswer(w: Words, f: CircuitFacts): string {
  const tips: string[] = [];
  for (const p of f.parts) {
    if (p.inputs.length === 2 && p.inputs[0].from && p.inputs[0].from === p.inputs[1].from) {
      tips.push(w.sameInputs(p.label, p.type, p.inputs[0].from));
    }
    if (p.type === "NOT" && p.inputs[0]?.from) {
      const src = f.parts.find((q) => q.label === p.inputs[0].from);
      if (src?.type === "NOT") tips.push(w.doubleNot(src.label, p.label));
    }
  }
  return tips.length > 0 ? [w.simplifyIntro, ...tips].join(" ") : w.nothingToSimplify;
}

/** Local, circuit-aware explanation for a validated Free Lab tutor request. */
export function getFreeLabLocalExplanation(request: FreeLabTutorRequest): TutorResponse {
  const lang = request.language;
  const w = WORDS[lang];
  const facts = describeFreeLabCircuit(request);
  const topic = freeLabTopic(request);
  let reply: string;
  if (topic === "half-adder") reply = w.halfAdderHow;
  else if (topic === "full-adder") reply = w.fullAdderHow;
  else if (topic === "nand-nor") reply = w.nandNor;
  else if (typeof topic === "object") {
    reply = `${glossary(lang, `freeLab.explain.what.${topic.gate}`)} ${glossary(lang, `freeLab.explain.rule.${topic.gate}`)}`;
  } else if (facts.empty) reply = w.empty;
  else if (topic === "circuit") reply = circuitAnswer(w, lang, facts);
  else if (topic === "problems") reply = problemsAnswer(w, lang, facts, request.recentError);
  else if (topic === "selected") reply = selectedAnswer(w, lang, facts);
  else if (topic === "simplify") reply = simplifyAnswer(w, facts);
  else reply = `${w.offline} ${circuitAnswer(w, lang, facts)}`;
  return { reply: reply.trim().slice(0, 2000) };
}
