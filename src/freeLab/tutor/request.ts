/**
 * L2 — Free Lab tutor request: snapshot + strict validation (owner: Member B).
 *
 * Pure (no DOM, no fetch, no Worker APIs): used by the browser TutorClient
 * AND by the Worker route, so both sides accept exactly the same requests.
 *
 * The request carries circuit STRUCTURE only — part ids, types, labels,
 * switch values and wires. Every signal is recomputed from it with the pure
 * Free Lab engine (facts.ts), so a client can never make the tutor state a
 * wrong output, and `null` (unresolved) can never arrive as 0.
 *
 * Validation is closed at every level: unknown fields, malformed ids or
 * labels, unknown types, wrong port references, duplicate drivers, loops,
 * more than FREE_LAB_MAX_COMPONENTS parts or FREE_LAB_TUTOR_MAX_CONNECTIONS
 * wires are all rejected with a short opaque code.
 */
import type {
  FreeLabTutorComponent,
  FreeLabTutorConnection,
  FreeLabTutorIntent,
  FreeLabTutorRequest,
} from "../../types/tutor";
import type { Language } from "../../types/app";
import { FREE_LAB_COMPONENT_TYPES, FREE_LAB_MAX_COMPONENTS, PORTS } from "../contracts/ports";
import type {
  ComponentId,
  FreeLabCircuit,
  FreeLabComponent,
  FreeLabComponentType,
  FreeLabConnection,
  FreeLabErrorCode,
} from "../contracts/types";
import { analyzeCircuit } from "../engine/graph";

/** Each of the 12 parts has at most two inputs, and each input one wire. */
export const FREE_LAB_TUTOR_MAX_CONNECTIONS = FREE_LAB_MAX_COMPONENTS * 2;
export const FREE_LAB_TUTOR_USER_MESSAGE_MAX_CHARS = 500;

/** Ids as the store mints them ("c1", "c12"); conservative so no text rides in them. */
const ID_RE = /^[a-z][a-z0-9]{0,15}$/;

/** Label prefix per type, exactly as the store mints labels ("XOR 2", "SW 1"). */
export const TUTOR_LABEL_PREFIX: Readonly<Record<FreeLabComponentType, string>> = {
  AND: "AND",
  OR: "OR",
  NOT: "NOT",
  NAND: "NAND",
  NOR: "NOR",
  XOR: "XOR",
  XNOR: "XNOR",
  SWITCH: "SW",
  LED: "LED",
};
const LABEL_NUMBER_RE = /^[1-9][0-9]{0,3}$/;

const INTENTS: ReadonlySet<string> = new Set<FreeLabTutorIntent>([
  "explain-circuit",
  "explain-selected",
  "find-problems",
  "user-question",
]);
const LANGUAGES: ReadonlySet<string> = new Set<Language>(["en", "ms"]);

/** Every FreeLabErrorCode (the Record forces this list to stay complete). */
const ERROR_CODES: Readonly<Record<FreeLabErrorCode, true>> = {
  "component-limit": true,
  "duplicate-component-id": true,
  "unknown-component": true,
  "unknown-type": true,
  "unknown-port": true,
  "board-full": true,
  "invalid-position": true,
  "off-grid": true,
  "out-of-bounds": true,
  overlap: true,
  "invalid-rotation": true,
  "duplicate-connection-id": true,
  "unknown-connection": true,
  "wrong-direction": true,
  "self-connection": true,
  "input-already-driven": true,
  cycle: true,
};
export function isFreeLabErrorCode(code: unknown): code is FreeLabErrorCode {
  return typeof code === "string" && Object.prototype.hasOwnProperty.call(ERROR_CODES, code);
}

const REQUEST_FIELDS = new Set(["lab", "language", "intent", "circuit", "selectedId", "recentError", "userMessage"]);
const CIRCUIT_FIELDS = new Set(["components", "connections"]);
const COMPONENT_FIELDS = new Set(["id", "type", "label", "value"]);
const CONNECTION_FIELDS = new Set(["from", "to", "port"]);

export type FreeLabTutorValidation = { ok: true; value: FreeLabTutorRequest } | { ok: false; error: string };

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const onlyKnown = (o: Record<string, unknown>, known: ReadonlySet<string>) => Object.keys(o).every((k) => known.has(k));

/** Validates and normalizes a Free Lab tutor request (defensive copy). */
export function validateFreeLabTutorRequest(input: unknown): FreeLabTutorValidation {
  if (!isPlainObject(input)) return { ok: false, error: "invalid-body" };
  if (!onlyKnown(input, REQUEST_FIELDS)) return { ok: false, error: "unsupported-field" };
  if (input.lab !== "free-lab") return { ok: false, error: "invalid-lab" };
  if (typeof input.language !== "string" || !LANGUAGES.has(input.language)) return { ok: false, error: "invalid-language" };
  if (typeof input.intent !== "string" || !INTENTS.has(input.intent)) return { ok: false, error: "invalid-intent" };

  const circuit = input.circuit;
  if (!isPlainObject(circuit) || !onlyKnown(circuit, CIRCUIT_FIELDS)) return { ok: false, error: "invalid-circuit" };
  const rawComponents = circuit.components;
  const rawConnections = circuit.connections;
  if (!Array.isArray(rawComponents) || !Array.isArray(rawConnections)) return { ok: false, error: "invalid-circuit" };
  if (rawComponents.length > FREE_LAB_MAX_COMPONENTS) return { ok: false, error: "too-many-components" };
  if (rawConnections.length > FREE_LAB_TUTOR_MAX_CONNECTIONS) return { ok: false, error: "too-many-connections" };

  const components: FreeLabTutorComponent[] = [];
  const byId = new Map<string, FreeLabTutorComponent>();
  const labels = new Set<string>();
  for (const c of rawComponents) {
    if (!isPlainObject(c) || !onlyKnown(c, COMPONENT_FIELDS)) return { ok: false, error: "invalid-component" };
    const { id, type, label, value } = c;
    if (typeof id !== "string" || !ID_RE.test(id)) return { ok: false, error: "invalid-component-id" };
    if (byId.has(id)) return { ok: false, error: "duplicate-component-id" };
    if (typeof type !== "string" || !(FREE_LAB_COMPONENT_TYPES as readonly string[]).includes(type)) {
      return { ok: false, error: "invalid-component-type" };
    }
    const t = type as FreeLabComponentType;
    if (typeof label !== "string" || labels.has(label)) return { ok: false, error: "invalid-component-label" };
    const [prefix, number, ...rest] = label.split(" ");
    if (rest.length > 0 || prefix !== TUTOR_LABEL_PREFIX[t] || !LABEL_NUMBER_RE.test(number ?? "")) {
      return { ok: false, error: "invalid-component-label" };
    }
    if (t === "SWITCH" ? value !== 0 && value !== 1 : value !== undefined) {
      return { ok: false, error: "invalid-switch-value" };
    }
    const part: FreeLabTutorComponent = t === "SWITCH" ? { id, type: t, label, value: value as 0 | 1 } : { id, type: t, label };
    components.push(part);
    byId.set(id, part);
    labels.add(label);
  }

  const connections: FreeLabTutorConnection[] = [];
  const driven = new Set<string>();
  for (const k of rawConnections) {
    if (!isPlainObject(k) || !onlyKnown(k, CONNECTION_FIELDS)) return { ok: false, error: "invalid-connection" };
    const { from, to, port } = k;
    if (typeof from !== "string" || typeof to !== "string" || (port !== "in1" && port !== "in2")) {
      return { ok: false, error: "invalid-connection" };
    }
    const source = byId.get(from);
    const sink = byId.get(to);
    if (!source || !sink) return { ok: false, error: "unknown-connection-component" };
    if (PORTS[source.type].outputs.length === 0) return { ok: false, error: "invalid-connection-source" };
    if (!PORTS[sink.type].inputs.includes(port)) return { ok: false, error: "invalid-connection-port" };
    if (from === to) return { ok: false, error: "invalid-connection-self" };
    const key = `${to}:${port}`;
    if (driven.has(key)) return { ok: false, error: "input-already-driven" };
    driven.add(key);
    connections.push({ from, to, port });
  }

  const normalized: FreeLabTutorRequest = {
    lab: "free-lab",
    language: input.language as Language,
    intent: input.intent as FreeLabTutorIntent,
    circuit: { components, connections },
  };
  // The same structural analysis the engine runs (catches loops, which the
  // store never creates).
  if (analyzeCircuit(fromTutorCircuit(normalized.circuit)).errors.length > 0) {
    return { ok: false, error: "invalid-circuit" };
  }

  if (input.selectedId !== undefined) {
    if (typeof input.selectedId !== "string" || !byId.has(input.selectedId)) return { ok: false, error: "invalid-selected-id" };
    normalized.selectedId = input.selectedId;
  }
  if (input.recentError !== undefined) {
    if (!isFreeLabErrorCode(input.recentError)) return { ok: false, error: "invalid-recent-error" };
    normalized.recentError = input.recentError;
  }
  if (input.userMessage !== undefined) {
    if (typeof input.userMessage !== "string") return { ok: false, error: "invalid-user-message" };
    const text = input.userMessage.trim().slice(0, FREE_LAB_TUTOR_USER_MESSAGE_MAX_CHARS);
    if (text.length > 0) normalized.userMessage = text;
  }
  return { ok: true, value: normalized };
}

// ── Snapshot conversion ─────────────────────────────────────────────────

/** The authoritative circuit as a tutor snapshot (structure only). */
export function toTutorCircuit(circuit: FreeLabCircuit): FreeLabTutorRequest["circuit"] {
  return {
    components: circuit.components.map((c) =>
      c.type === "SWITCH" ? { id: c.id, type: c.type, label: c.label, value: c.value } : { id: c.id, type: c.type, label: c.label }
    ),
    connections: circuit.connections.map((k) => ({ from: k.from.componentId, to: k.to.componentId, port: k.to.portId })),
  };
}

/**
 * A snapshot back as an engine circuit. Positions are placeholders: the
 * engine never reads them (evaluate.ts), and logic does not depend on them.
 */
export function fromTutorCircuit(snapshot: FreeLabTutorRequest["circuit"]): FreeLabCircuit {
  const components: FreeLabComponent[] = snapshot.components.map((c, i) => {
    const base = { id: c.id as ComponentId, label: c.label, position: { x: i, z: 0 }, rotation: 0 as const };
    if (c.type === "SWITCH") return { ...base, type: "SWITCH", value: c.value === 1 ? 1 : 0 };
    if (c.type === "LED") return { ...base, type: "LED" };
    return { ...base, type: c.type };
  });
  const connections: FreeLabConnection[] = snapshot.connections.map((k, i) => ({
    id: `w${i + 1}`,
    from: { componentId: k.from, portId: "out" },
    to: { componentId: k.to, portId: k.port },
  }));
  return { version: 1, components, connections };
}

/** Stable text identity of a circuit's logic (detects changes while a request is pending). */
export function tutorCircuitSignature(circuit: FreeLabCircuit): string {
  return JSON.stringify(toTutorCircuit(circuit));
}

export interface FreeLabTutorAsk {
  readonly language: Language;
  readonly intent: FreeLabTutorIntent;
  readonly selectedId?: ComponentId | null;
  readonly recentError?: FreeLabErrorCode | null;
  readonly userMessage?: string;
}

/** Build a request from the store's current circuit (no positions, no camera data). */
export function buildFreeLabTutorRequest(circuit: FreeLabCircuit, ask: FreeLabTutorAsk): FreeLabTutorRequest {
  const snapshot = toTutorCircuit(circuit);
  const selected = ask.selectedId && snapshot.components.some((c) => c.id === ask.selectedId) ? ask.selectedId : undefined;
  return {
    lab: "free-lab",
    language: ask.language,
    intent: ask.intent,
    circuit: snapshot,
    ...(selected ? { selectedId: selected } : {}),
    ...(ask.recentError ? { recentError: ask.recentError } : {}),
    ...(ask.userMessage?.trim() ? { userMessage: ask.userMessage.trim().slice(0, FREE_LAB_TUTOR_USER_MESSAGE_MAX_CHARS) } : {}),
  };
}
