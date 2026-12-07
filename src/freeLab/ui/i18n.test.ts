import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { en } from "../../i18n/en";
import { ms } from "../../i18n/ms";
import { FREE_LAB_COMPONENT_TYPES, type FreeLabErrorCode } from "../contracts";

function resolve(dict: unknown, path: string): unknown {
  let node: unknown = dict;
  for (const seg of path.split(".")) {
    if (typeof node !== "object" || node === null || !(seg in node)) return undefined;
    node = (node as Record<string, unknown>)[seg];
  }
  return node;
}

function literalKeys(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return literalKeys(full);
    if (!/\.tsx?$/.test(entry) || entry.endsWith(".test.ts")) return [];
    return [...readFileSync(full, "utf8").matchAll(/\bt\(\s*"([^"]+)"/g)].map((m) => m[1]);
  });
}

// Every error code the contract can produce. Typed as a Record so adding a
// code to FreeLabErrorCode without a translation fails to compile.
const ERROR_CODES: Record<FreeLabErrorCode, true> = {
  "component-limit": true, "board-full": true, "duplicate-component-id": true, "unknown-component": true,
  "unknown-type": true, "unknown-port": true, "invalid-position": true, "off-grid": true,
  "out-of-bounds": true, overlap: true, "invalid-rotation": true, "duplicate-connection-id": true,
  "unknown-connection": true, "wrong-direction": true, "self-connection": true,
  "input-already-driven": true, cycle: true,
};

describe("Free Lab translations (EN + BM)", () => {
  const dynamicKeys = [
    ...FREE_LAB_COMPONENT_TYPES.map((t) => `freeLab.types.${t}`),
    ...["in1", "in2", "out"].map((p) => `freeLab.ports.${p}`),
    ...Object.keys(ERROR_CODES).map((c) => `freeLab.errors.${c}`),
    "freeLab.signal.high", "freeLab.signal.low", "freeLab.signal.unresolved",
    // Used by Member A's FreeLabScene (src/freeLab/scene/) after K0.
    "freeLab.contextLost", "freeLab.reload",
    // L2: tutor suggestions are looked up from tutor/suggestions.ts.
    ...["start", "circuit", "ledOff", "missing", "selected", "halfAdder", "fullAdder", "nandNor", "simplify"].map((k) => `freeLab.tutor.suggest.${k}`),
  ];

  it("has every runtime-built key in both languages", () => {
    for (const key of dynamicKeys) {
      expect(typeof resolve(en, key), `en ${key}`).toBe("string");
      expect(typeof resolve(ms, key), `ms ${key}`).toBe("string");
    }
  });

  it("has every literal t() key used by the Free Lab in both languages", () => {
    const keys = [...new Set(literalKeys(join(__dirname, "..")))];
    expect(keys.length).toBeGreaterThan(20);
    for (const key of keys) {
      expect(typeof resolve(en, key), `en ${key}`).toBe("string");
      expect(typeof resolve(ms, key), `ms ${key}`).toBe("string");
    }
  });

  it("has the lab selection card in both languages, translated rather than copied", () => {
    for (const k of ["title", "badge", "description", "enter"]) {
      expect(typeof resolve(ms, `labSelect.freeLab.${k}`)).toBe("string");
    }
    expect(resolve(ms, "freeLab.title")).not.toBe(resolve(en, "freeLab.title"));
  });
});
