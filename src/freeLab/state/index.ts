/** Batch I2 — Free Lab authoritative state (public surface). */
export { useFreeLabStore, type FreeLabStoreState } from "./store";
export {
  LABEL_PREFIX,
  addComponent,
  connect,
  createModel,
  deleteComponent,
  disconnect,
  findFreeCell,
  preferredSlots,
  moveComponent,
  rotateComponent,
  toggleSwitch,
  type FreeCell,
  type FreeLabModel,
  type ModelResult,
} from "./model";
export {
  componentSignal,
  connectionRows,
  destinationOptions,
  signalAt,
  sourceOptions,
  type ConnectionRow,
  type PortOption,
} from "./selectors";
