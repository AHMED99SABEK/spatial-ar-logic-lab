/**
 * i18n regression tests — Member 1 Batch 1 repairs.
 *
 * 1. Every `t("...")` string literal used in the UI components resolves to
 *    a real key in BOTH dictionaries (en + ms). Guards against the
 *    `labSelect.comingSoon` bug where the completion overlay rendered the
 *    raw key path on screen.
 * 2. The dictionaries stay structurally mirrored (ms mirrors en, key for
 *    key) — the compile-time type already enforces this for checked code,
 *    this test keeps the invariant observable.
 */

import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { en } from "../../i18n/en";
import { ms } from "../../i18n/ms";

function resolvePath(dict: unknown, path: string): unknown {
  let node: unknown = dict;
  for (const segment of path.split(".")) {
    if (typeof node !== "object" || node === null || !(segment in node)) return undefined;
    node = (node as Record<string, unknown>)[segment];
  }
  return node;
}

function collectTKeys(dir: string): string[] {
  const keys: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      keys.push(...collectTKeys(full));
    } else if (entry.endsWith(".tsx")) {
      const source = readFileSync(full, "utf8");
      // Static t("...") literals only — dynamic paths (t(`...`) templates)
      // are covered by their literal-only usage pattern in this codebase.
      for (const match of source.matchAll(/\bt\(\s*"([^"]+)"/g)) {
        keys.push(match[1]);
      }
    }
  }
  return keys;
}

describe("i18n dictionary completeness", () => {
  const usedKeys = [...new Set(collectTKeys(join(__dirname, "../")))].sort();

  it("finds t() usages to check (guard against a silent empty scan)", () => {
    expect(usedKeys.length).toBeGreaterThan(100);
  });

  it("every t() key used in components resolves in the English dictionary", () => {
    const missing = usedKeys.filter((k) => typeof resolvePath(en, k) !== "string");
    expect(missing).toEqual([]);
  });

  it("every t() key used in components resolves in the Malay dictionary", () => {
    const missing = usedKeys.filter((k) => typeof resolvePath(ms, k) !== "string");
    expect(missing).toEqual([]);
  });

  it("the Malay dictionary mirrors the English dictionary key-for-key", () => {
    function pathsOf(d: unknown, p = ""): string[] {
      if (typeof d === "string") return [p];
      if (typeof d !== "object" || d === null) return [];
      return Object.entries(d).flatMap(([k, v]) => pathsOf(v, p ? `${p}.${k}` : k));
    }
    expect(pathsOf(ms)).toEqual(pathsOf(en));
  });
});
