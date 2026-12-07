/**
 * Batch L1.1 — gesture-accessible parts tray (pure logic, framework-free).
 *
 * A compact tray in the corner of the Free Lab camera workspace lets the
 * learner add parts without touching the screen:
 *
 *   1. open it deliberately: point at the tray handle and hold for
 *      TRAY_OPEN_DWELL_MS, or pinch on the handle;
 *   2. point at (or hover the pinch point over) one of the nine parts;
 *   3. pinch: the part is added through the scene's `onAdd` intent (the
 *      authoritative store places and validates it), and the tray closes;
 *   4. move the new part with the existing pinch-drag.
 *
 * Safety rules (all unit-tested):
 *  - A part is added only on the RISING edge of a pinch that started while
 *    the hand was seen open ("armed"), so a sustained pinch adds one part,
 *    and a pinch already held when tracking resumes adds nothing.
 *  - The tray owns ("consumes") every hand frame while it is open and the
 *    whole pinch it accepted, so the board never also starts a drag, toggles
 *    a switch or runs the point-to-learn dwell underneath it.
 *  - Tracking loss clears any hover/dwell/pinch in progress; the tray then
 *    closes itself if the hand stays away for TRAY_LOST_CLOSE_MS.
 *  - A modal UI (enabled = false) closes the tray and ignores input.
 *
 * All coordinates are CSS pixels relative to the scene container, the same
 * box as the 3D canvas, so the hand pointer, the tray and the board agree.
 */
import { FREE_LAB_COMPONENT_TYPES } from "../contracts/ports";
import type { FreeLabComponentType } from "../contracts/types";

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface TrayCell {
  readonly type: FreeLabComponentType;
  readonly rect: Rect;
}

export interface TrayLayout {
  readonly handle: Rect;
  readonly panel: Rect;
  readonly cells: readonly TrayCell[];
}

/** Hold a point on the handle this long to open or close the tray (ms). */
export const TRAY_OPEN_DWELL_MS = 700;
/** A hover this recent still counts when the pinch lands just off the cell (ms). */
export const TRAY_HOVER_GRACE_MS = 300;
/** The tray closes itself when no hand is seen for this long (ms). */
export const TRAY_LOST_CLOSE_MS = 1500;
/** …or when it stays open this long without a hover or a pinch (ms). */
export const TRAY_IDLE_CLOSE_MS = 10_000;
/** Extra hit area around the handle for an imprecise fingertip (px). */
export const TRAY_HANDLE_HAND_PAD_PX = 12;

const MARGIN = 8;
const GAP = 6;
const PAD = 6;
const HANDLE_H = 44;
const HANDLE_W = 104;
const COLUMNS = 3;

/** Cell edge (px): ~12% of the short side, never below a 44 px touch target. */
export function trayCellSize(width: number, height: number): number {
  return Math.round(Math.min(60, Math.max(44, Math.min(width, height) * 0.12)));
}

/** Tray geometry for a scene of the given CSS size (top-left corner). */
export function trayLayout(width: number, height: number): TrayLayout {
  const cell = trayCellSize(width, height);
  const handle: Rect = { x: MARGIN, y: MARGIN, w: HANDLE_W, h: HANDLE_H };
  const rows = Math.ceil(FREE_LAB_COMPONENT_TYPES.length / COLUMNS);
  const panel: Rect = {
    x: MARGIN,
    y: MARGIN + HANDLE_H + GAP,
    w: PAD * 2 + COLUMNS * cell + (COLUMNS - 1) * GAP,
    h: PAD * 2 + rows * cell + (rows - 1) * GAP,
  };
  const cells = FREE_LAB_COMPONENT_TYPES.map((type, i) => ({
    type,
    rect: {
      x: panel.x + PAD + (i % COLUMNS) * (cell + GAP),
      y: panel.y + PAD + Math.floor(i / COLUMNS) * (cell + GAP),
      w: cell,
      h: cell,
    },
  }));
  return { handle, panel, cells };
}

function inside(r: Rect, p: { x: number; y: number }, pad = 0): boolean {
  return p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + r.h + pad;
}

/**
 * The part under a point. Each cell's hit box extends half a gap on every
 * side, so the grid has no dead zones between cells.
 */
export function trayCellAt(layout: TrayLayout, p: { x: number; y: number } | null): FreeLabComponentType | null {
  if (!p || !inside(layout.panel, p)) return null;
  for (const c of layout.cells) if (inside(c.rect, p, GAP / 2)) return c.type;
  return null;
}

export function onTrayHandle(layout: TrayLayout, p: { x: number; y: number } | null): boolean {
  return Boolean(p && inside(layout.handle, p, TRAY_HANDLE_HAND_PAD_PX));
}

/** One hand observation in scene CSS px. */
export interface TrayHand {
  /** Pinch point (the hand pointer). */
  readonly x: number;
  readonly y: number;
  readonly grab: boolean;
  /** Index fingertip while the hand holds a pointing pose, else null. */
  readonly point: { readonly x: number; readonly y: number } | null;
}

export interface TrayState {
  readonly open: boolean;
  /** Dwell start on the handle (ms), null when not pointing at it. */
  readonly handleSince: number | null;
  /** The handle dwell already fired; point away before it can fire again. */
  readonly handleFired: boolean;
  readonly hover: FreeLabComponentType | null;
  readonly hoverAt: number;
  /** The tray owns the current pinch until it is released. */
  readonly consuming: boolean;
  /** An open hand has been seen since the last loss, so a pinch edge counts. */
  readonly armed: boolean;
  readonly wasGrab: boolean;
  readonly lastHandAt: number;
  /** Last hover, pinch or open time (for the idle close). */
  readonly lastActivityAt: number;
}

export const TRAY_CLOSED: TrayState = {
  open: false,
  handleSince: null,
  handleFired: false,
  hover: null,
  hoverAt: 0,
  consuming: false,
  armed: false,
  wasGrab: false,
  lastHandAt: 0,
  lastActivityAt: 0,
};

export interface TrayInput {
  readonly now: number;
  /** null = no hand (tracking lost or the hand left the canvas). */
  readonly hand: TrayHand | null;
  readonly layout: TrayLayout;
  /** False while a modal UI owns input. */
  readonly enabled: boolean;
  /** The board already holds the maximum number of parts. */
  readonly full: boolean;
}

export type TrayRejection = "full";

export interface TrayStep {
  readonly state: TrayState;
  /** Part to add this frame (at most one per pinch). */
  readonly add: FreeLabComponentType | null;
  /** True when the board must not see this frame's pinch or pointing. */
  readonly consume: boolean;
  /** 0..1 dwell progress on the handle (for the ring). */
  readonly handleProgress: number;
  /** A pinch on a part that could not be accepted. */
  readonly rejected: { readonly type: FreeLabComponentType; readonly reason: TrayRejection } | null;
}

function result(state: TrayState, consume: boolean): TrayStep {
  return { state, add: null, consume, handleProgress: 0, rejected: null };
}

/** Close when the hand has been away or idle too long (call on a timer too). */
export function expireTray(state: TrayState, now: number): TrayState {
  if (!state.open) return state;
  if (now - state.lastHandAt > TRAY_LOST_CLOSE_MS || now - state.lastActivityAt > TRAY_IDLE_CLOSE_MS) {
    return { ...state, open: false, hover: null, handleSince: null };
  }
  return state;
}

/** Advance the tray with one hand observation (or a loss). */
export function stepTray(prev: TrayState, input: TrayInput): TrayStep {
  const { now, hand, layout } = input;

  if (!input.enabled) {
    return result({ ...TRAY_CLOSED, lastHandAt: prev.lastHandAt }, false);
  }

  // Tracking loss: cancel everything in progress; the pinch must be
  // re-formed from an open hand before it counts again.
  if (!hand) {
    const state = expireTray(
      { ...prev, handleSince: null, handleFired: false, hover: null, consuming: false, armed: false, wasGrab: false },
      now
    );
    return result(state, false);
  }

  const rising = hand.grab && !prev.wasGrab;
  let s: TrayState = {
    ...prev,
    wasGrab: hand.grab,
    armed: prev.armed || !hand.grab,
    lastHandAt: now,
  };

  // A pinch the tray accepted stays the tray's until it is released.
  if (s.consuming) {
    if (!hand.grab) s = { ...s, consuming: false };
    return result(expireTray(s, now), true);
  }

  // Handle: a steady point (dwell) or a pinch toggles the tray.
  const pointingAtHandle = !hand.grab && onTrayHandle(layout, hand.point);
  let handleProgress = 0;
  if (pointingAtHandle) {
    const since = s.handleSince ?? now;
    s = { ...s, handleSince: since };
    if (!s.handleFired) {
      handleProgress = Math.min(1, (now - since) / TRAY_OPEN_DWELL_MS);
      if (now - since >= TRAY_OPEN_DWELL_MS) {
        s = { ...s, open: !s.open, handleFired: true, hover: null, lastActivityAt: now };
        handleProgress = 0;
      }
    }
  } else {
    s = { ...s, handleSince: null, handleFired: false };
  }

  if (rising && s.armed && onTrayHandle(layout, { x: hand.x, y: hand.y })) {
    s = { ...s, open: !s.open, hover: null, consuming: true, armed: false, lastActivityAt: now };
    return { state: s, add: null, consume: true, handleProgress: 0, rejected: null };
  }

  if (!s.open) {
    // Closed: only the handle area is the tray's; the board gets the rest.
    return { state: s, add: null, consume: pointingAtHandle, handleProgress, rejected: null };
  }

  // Open: the hand is in menu mode. Hover follows the fingertip, or the
  // pinch point of an open hand (where a pinch would land).
  if (!hand.grab) {
    const hover = trayCellAt(layout, hand.point ?? { x: hand.x, y: hand.y });
    s = hover ? { ...s, hover, hoverAt: now, lastActivityAt: now } : { ...s, hover: null };
  }

  if (rising) {
    if (!s.armed) return { state: { ...s, consuming: true }, add: null, consume: true, handleProgress, rejected: null };
    const pinch = { x: hand.x, y: hand.y };
    if (inside(layout.panel, pinch)) {
      const target = trayCellAt(layout, pinch) ?? (prev.hover && now - prev.hoverAt <= TRAY_HOVER_GRACE_MS ? prev.hover : null);
      s = { ...s, consuming: true, armed: false, lastActivityAt: now };
      if (!target) return { state: s, add: null, consume: true, handleProgress, rejected: null };
      if (input.full) return { state: s, add: null, consume: true, handleProgress, rejected: { type: target, reason: "full" } };
      return { state: { ...s, open: false, hover: null }, add: target, consume: true, handleProgress: 0, rejected: null };
    }
    // A pinch away from the tray dismisses it (and is not passed to the board).
    return { state: { ...s, open: false, hover: null, consuming: true, armed: false }, add: null, consume: true, handleProgress: 0, rejected: null };
  }

  return { state: expireTray(s, now), add: null, consume: true, handleProgress, rejected: null };
}
