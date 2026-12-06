/**
 * Batch I2 — localized text helpers for the Free Lab UI (owner: Member B).
 * Every string comes from src/i18n (EN/BM); these only build key paths.
 */
import type { FreeLabComponentType, FreeLabValidationError, PortId, Signal } from "../contracts";

type T = (path: string, values?: Record<string, string | number>) => string;

export const typeName = (t: T, type: FreeLabComponentType) => t(`freeLab.types.${type}`);

export const portName = (t: T, portId: PortId) => t(`freeLab.ports.${portId}`);

export function signalText(t: T, signal: Signal): string {
  if (signal === 1) return t("freeLab.signal.high");
  if (signal === 0) return t("freeLab.signal.low");
  return t("freeLab.signal.unresolved");
}

/** The first error of a rejected action, as a learner-facing sentence. */
export function errorText(t: T, errors: readonly FreeLabValidationError[]): string | null {
  const first = errors[0];
  return first ? t(`freeLab.errors.${first.code}`) : null;
}
