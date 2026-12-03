/**
 * Structural types for the Cloudflare runtime surfaces the Worker uses
 * (Durable Objects). Member 4.
 *
 * The repo deliberately does not depend on @cloudflare/workers-types: the
 * existing Worker code (llmProvider/tutorRoute) hand-writes its env and
 * fetch interfaces, and adding the full types package as a dependency
 * requires integration-lead approval (AGENTS.md hard rule 6). These
 * structural declarations cover exactly the DO surface the rate limiter
 * touches; the real runtime (workerd via Miniflare / Cloudflare) provides
 * the implementations.
 */

/** Keyed SHA-256 digest of a trusted connection identifier. */
export type IpHash = string;

export interface SqlExecResult {
  toArray(): Array<Record<string, unknown>>;
  /** Raw iterator form (unused; kept minimal). */
  // next(): IteratorResult<Record<string, unknown>>;
}

export interface DurableObjectSqlStorage {
  exec(query: string, ...bindings: (string | number)[]): SqlExecResult;
}

export interface DurableObjectStorage {
  sql: DurableObjectSqlStorage;
}

export interface DurableObjectState {
  storage: DurableObjectStorage;
  /** Runs once, awaited before the object accepts requests. */
  blockConcurrencyWhile<T>(fn: () => Promise<T>): Promise<T>;
}

export interface DurableObjectStub {
  fetch(input: RequestInfo, init?: RequestInit): Promise<Response>;
}

export interface DurableObjectId {
  toString(): string;
}

export interface DurableObjectNamespace {
  idFromName(name: string): DurableObjectId;
  get(id: DurableObjectId): DurableObjectStub;
}
