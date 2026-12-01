// Internationalization entry point. The language lives in the shared store
// (settings.language) so switching cannot reset lesson progress — components
// read translations through the useT hook below.
import { createContext, useContext, useMemo } from "react";
import type { ReactNode } from "react";
import { useAppStore } from "../store/useAppStore";
import type { Language } from "../types/app";
import { en, type TranslationKeys } from "./en";
import { ms } from "./ms";

const dictionaries: Record<Language, TranslationKeys> = { en, ms };

/** Replace {placeholders} in a template with provided values. */
function interpolate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in values ? String(values[key]) : `{${key}}`
  );
}

type TFunc = {
  /** Path into the dictionary, e.g. t("workspace.objectives.place-and") */
  (path: string): string;
  (path: string, values: Record<string, string | number>): string;
};

function resolve(dict: TranslationKeys, path: string): string {
  let node: unknown = dict;
  for (const segment of path.split(".")) {
    if (typeof node !== "object" || node === null || !(segment in node)) {
      // Missing key: visible in dev, fail-soft in production builds.
      if (import.meta.env.DEV) console.warn(`[i18n] missing key: ${path}`);
      return path;
    }
    node = (node as Record<string, unknown>)[segment];
  }
  return typeof node === "string" ? node : path;
}

const LanguageContext = createContext<Language>("en");

export function LanguageProvider({ children }: { children: ReactNode }) {
  const language = useAppStore((s) => s.settings.language);
  return <LanguageContext.Provider value={language}>{children}</LanguageContext.Provider>;
}

/** Hook for translated strings. Usage: t("nav.back") / t("workspace.testProgress", { done: 1 }) */
export function useT(): TFunc {
  const language = useContext(LanguageContext);
  return useMemo(() => {
    const dict = dictionaries[language];
    const t = ((path: string, values?: Record<string, string | number>) => {
      const template = resolve(dict, path);
      return values ? interpolate(template, values) : template;
    }) as TFunc;
    return t;
  }, [language]);
}

export { dictionaries };
export type { TranslationKeys };
