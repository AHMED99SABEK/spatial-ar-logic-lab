/**
 * L2 — Free Lab tutor panel. No DOM library is installed, so the panel is
 * rendered to static HTML (react-dom/server) and the session logic that
 * turns responses into conversation turns is tested as a pure function.
 * Server rendering only sees the stores' initial state (empty board,
 * English), so board-dependent suggestions are tested in
 * tutor/tutor.test.ts and the Malay panel in the browser checks.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import { useFreeLabStore } from "../state";
import { trayLayout } from "../scene/gestureTray";
import { FreeLabTutorPanel } from "./FreeLabTutorPanel";
import { turnForResponse, type FreeLabTutorSession, type TutorTurn } from "./useFreeLabTutor";

const S = useFreeLabStore.getState;
const session = (over: Partial<FreeLabTutorSession> = {}): FreeLabTutorSession => ({ turns: [], busy: false, live: null, ask: () => {}, ...over });
const render = (s: FreeLabTutorSession) => renderToStaticMarkup(createElement(FreeLabTutorPanel, { session: s, onClose: () => {} }));

beforeEach(() => S().reset());

describe("Free Lab tutor panel", () => {
  it("opens with an introduction, empty-board suggestions, a labelled input and a close button", () => {
    const html = render(session());
    expect(html).toContain("Ask me about your circuit");
    expect(html).toContain('data-tutor-suggestion="start"');
    expect(html).toContain('data-tutor-suggestion="halfAdder"');
    expect(html).toContain('aria-label="Ask about your circuit…"');
    expect(html).toContain('aria-label="Close the AI tutor"');
    expect(html).toContain('maxLength="500"');
    expect(html).not.toContain("data-tutor-mode"); // no live/local claim before an answer
  });

  it("marks live and local answers honestly and flags answers about an older circuit", () => {
    const turns: TutorTurn[] = [
      { id: 1, kind: "user", text: "Why is my LED off?" },
      { id: 2, kind: "tutor", text: "LED 1 is off because SW 1 is LOW.", local: true, stale: true },
    ];
    const local = render(session({ turns, live: false }));
    expect(local).toContain('data-tutor-mode="local"');
    expect(local).toContain("Local guidance");
    expect(local).toContain("Built-in explanation (live AI unavailable).");
    expect(local).toContain("data-tutor-stale");
    const live = render(session({ turns: [{ id: 3, kind: "tutor", text: "Live.", local: false, stale: false }], live: true }));
    expect(live).toContain('data-tutor-mode="live"');
    expect(live).not.toContain("Built-in explanation");
    expect(live).not.toContain("data-tutor-stale");
  });

  it("shows a loading state and disables suggestions while waiting", () => {
    const html = render(session({ busy: true }));
    expect(html).toContain("data-tutor-busy");
    expect(html).toContain("Thinking…");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-tutor-suggestion/);
  });

  it("renders replies as plain text, never as HTML", () => {
    const html = render(session({ turns: [{ id: 1, kind: "tutor", text: '<img src=x onerror="alert(1)"><b>bold</b>', local: false, stale: false }], live: true }));
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
    expect(html).toContain("&lt;img");
  });
});

describe("tutor session: response → conversation turn", () => {
  it("drops cancelled and superseded answers, reports empty replies, and detects a changed circuit", () => {
    expect(turnForResponse({ reply: "", error: "tutor-cancelled" }, "a", "a", 1)).toBeNull();
    expect(turnForResponse({ reply: "", error: "tutor-superseded" }, "a", "b", 1)).toBeNull();
    expect(turnForResponse({ reply: "", error: "tutor-error" }, "a", "a", 2)).toEqual({ id: 2, kind: "error" });
    expect(turnForResponse({ reply: "Hi", model: "m" }, "a", "a", 3)).toEqual({ id: 3, kind: "tutor", text: "Hi", local: false, stale: false });
    expect(turnForResponse({ reply: "Hi", error: "tutor-fallback-network" }, "a", "b", 4)).toEqual({ id: 4, kind: "tutor", text: "Hi", local: true, stale: true });
  });
});

describe("no conflict with the gesture parts tray", () => {
  it("keeps the tutor out of the 3D scene, where the hand tray and board gestures live", () => {
    // The tray's hit boxes are computed inside the scene box only; the tutor
    // is rendered in the side panel (a different DOM region), so a hand
    // pinch or point can never reach a tutor control.
    const html = render(session());
    expect(html).not.toContain("data-free-lab-scene");
    expect(html).not.toContain("data-gesture-tray");
    const layout = trayLayout(928, 658);
    expect(layout.panel.x + layout.panel.w).toBeLessThan(928);
  });
});
