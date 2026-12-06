/** Batch I1 — Free Lab circuit engine (public surface). */
export { GATE_FUNCTIONS, applyGate } from "./gates";
export { analyzeCircuit, checkConnection, type CircuitAnalysis } from "./graph";
export { evaluateFreeLab } from "./evaluate";
export {
  addConnection,
  connectionsOf,
  removeComponent,
  removeConnection,
  validateConnection,
  type MutationResult,
} from "./mutations";
