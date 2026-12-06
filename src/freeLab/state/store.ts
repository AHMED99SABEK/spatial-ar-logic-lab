/**
 * Batch I2 — the one authoritative Free Lab store (owner: Member B).
 *
 * Separate from the Guided Lab's useAppStore: it never reads or writes the
 * guided sockets, inputs or lesson phase. Every action applies a pure model
 * function to the store's LATEST state (via get()) and returns the result
 * synchronously, so scene intents get an accurate accept/reject in the same
 * frame. The evaluation is recomputed only when the logical circuit changes.
 */
import { create } from "zustand";
import type {
  BoardPosition,
  ComponentId,
  ConnectionId,
  FreeLabComponentType,
  FreeLabIntentResult,
  FreeLabValidationError,
  OutputPortRef,
  PortRef,
  QuarterTurns,
} from "../contracts";
import {
  addComponent,
  connect,
  createModel,
  deleteComponent,
  disconnect,
  moveComponent,
  rotateComponent,
  toggleSwitch,
  type FreeLabModel,
  type ModelResult,
} from "./model";

export interface FreeLabStoreState {
  readonly model: FreeLabModel;
  readonly selectedId: ComponentId | null;
  readonly inspectedId: ComponentId | null;
  /** Source output chosen in the connect panel, waiting for a destination. */
  readonly connectSource: OutputPortRef | null;
  /** Errors from the most recent rejected action (cleared by the next success). */
  readonly lastErrors: readonly FreeLabValidationError[];

  addComponent(type: FreeLabComponentType): FreeLabIntentResult & { componentId?: ComponentId };
  moveComponent(id: ComponentId, position: BoardPosition): FreeLabIntentResult;
  nudgeComponent(id: ComponentId, dx: number, dz: number): FreeLabIntentResult;
  rotateComponent(id: ComponentId, rotation: QuarterTurns): FreeLabIntentResult;
  rotateBy(id: ComponentId, quarterTurns: 1 | -1): FreeLabIntentResult;
  toggleSwitch(id: ComponentId): FreeLabIntentResult;
  deleteComponent(id: ComponentId): FreeLabIntentResult;
  connect(from: PortRef, to: PortRef): FreeLabIntentResult;
  disconnect(id: ConnectionId): FreeLabIntentResult;
  select(id: ComponentId | null): void;
  inspect(id: ComponentId | null): void;
  setConnectSource(source: OutputPortRef | null): void;
  clearErrors(): void;
  reset(): void;
}

const initial = () => ({
  model: createModel(),
  selectedId: null,
  inspectedId: null,
  connectSource: null,
  lastErrors: [] as readonly FreeLabValidationError[],
});

export const useFreeLabStore = create<FreeLabStoreState>((set, get) => {
  /** Apply a model result to the latest state; return the intent result. */
  const commit = (r: ModelResult, extra: (s: FreeLabStoreState) => Partial<FreeLabStoreState> = () => ({})) => {
    if (!r.ok) {
      set({ lastErrors: r.errors });
      return { accepted: false as const, errors: r.errors };
    }
    if (r.model !== get().model) set((s) => ({ model: r.model, lastErrors: [], ...extra({ ...s, model: r.model }) }));
    else set({ lastErrors: [] });
    return { accepted: true as const };
  };

  /** Drop selection/inspection/connect state that points at a missing component. */
  const pruneStale = (s: FreeLabStoreState): Partial<FreeLabStoreState> => {
    const ids = new Set(s.model.circuit.components.map((c) => c.id));
    return {
      selectedId: s.selectedId && ids.has(s.selectedId) ? s.selectedId : null,
      inspectedId: s.inspectedId && ids.has(s.inspectedId) ? s.inspectedId : null,
      connectSource: s.connectSource && ids.has(s.connectSource.componentId) ? s.connectSource : null,
    };
  };

  return {
    ...initial(),

    addComponent(type) {
      const r = addComponent(get().model, type);
      const result = commit(r, () => (r.ok && r.componentId ? { selectedId: r.componentId } : {}));
      return r.ok && result.accepted ? { accepted: true, componentId: r.componentId } : result;
    },
    moveComponent: (id, position) => commit(moveComponent(get().model, id, position)),
    nudgeComponent(id, dx, dz) {
      const c = get().model.circuit.components.find((x) => x.id === id);
      if (!c) return commit({ ok: false, errors: [{ code: "unknown-component", componentIds: [id] }] });
      return commit(moveComponent(get().model, id, { x: c.position.x + dx, z: c.position.z + dz }));
    },
    rotateComponent: (id, rotation) => commit(rotateComponent(get().model, id, rotation)),
    rotateBy(id, quarterTurns) {
      const c = get().model.circuit.components.find((x) => x.id === id);
      if (!c) return commit({ ok: false, errors: [{ code: "unknown-component", componentIds: [id] }] });
      const next = (((c.rotation + quarterTurns) % 4) + 4) % 4;
      return commit(rotateComponent(get().model, id, next as QuarterTurns));
    },
    toggleSwitch: (id) => commit(toggleSwitch(get().model, id)),
    deleteComponent: (id) => commit(deleteComponent(get().model, id), pruneStale),
    connect: (from, to) => commit(connect(get().model, from, to), () => ({ connectSource: null })),
    disconnect: (id) => commit(disconnect(get().model, id)),

    select(id) {
      const exists = id === null || get().model.circuit.components.some((c) => c.id === id);
      const selectedId = exists ? id : null;
      // An open explanation belongs to the part it was opened for.
      const inspectedId = get().inspectedId === selectedId ? get().inspectedId : null;
      set({ selectedId, inspectedId });
    },
    inspect(id) {
      const exists = id === null || get().model.circuit.components.some((c) => c.id === id);
      set({ inspectedId: exists ? id : null });
    },
    setConnectSource: (source) => set({ connectSource: source }),
    clearErrors: () => set({ lastErrors: [] }),
    reset: () => set(initial()),
  };
});
